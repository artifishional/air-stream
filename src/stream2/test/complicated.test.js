import { stream2 as stream, Stream2 } from '../stream.mjs'
import { async } from '../../utils.mjs'

const { describe, test, expect } = globalThis

describe('complicated', () => {
  /**
   * Граф зависимостей (независимые источники -> локальные редьюсеры -> combine):
   *
   *   rc1 (WSP: 2 -> 3)                 rc2 (WSP: 2 -> 3)
   *         |                                 |
   *   red1 (reduce: 0 -> 2 -> 5)        red2 (reduce: 10 -> 14 -> 20)
   *          \                               /
   *           \                             /
   *            ──> stream.combine([red1, red2]) ──>
   *               ([0, 10] -> [2, 10] -> [2, 14] -> [5, 14] ->)
   */
  test('Classic combine from several sources', (done) => {
    const _ = async()
    const expected = [
      [/**/0, 10/**/],
      [/**/2, 10/**/],
      [/**/2, 14/**/],
      [/**/5, 14/**/],
      [/**/5, 20/**/],
    ]
    const queue1 = expected.values()
    let cb1
    const rc1 = stream.fromCbFn((_cb1) => {
      cb1 = _cb1
    })
    let cb2
    const rc2 = stream.fromCbFn((_cb2) => {
      cb2 = _cb2
    })
    _(() => {
      cb1(2)
      cb2(2)
    })
    _(() => {
      cb1(3)
      cb2(3)
    })
    const red1 = rc1.reduce((acc, next) => acc + next, { local: 0 })
    const red2 = rc2.reduce((acc, next) => acc + next * 2, { local: 10 })

    stream
      .combine([red1, red2], ([v1, v2]) => [v1, v2])
      .get(({ value }) => expect(value).toEqual(queue1.next().value))

    _(() => queue1.next().done && done())
  })

  /**
   * Граф зависимостей (подключение combine к уже активным
   *  веткам ромба с проигрыванием очереди ReT4):
   *
   *                    rc (WSP: 2 -> 3)
   *                   /                \
   *   red1 (0 -> 2 -> 5)              red2 (10 -> 14 -> 20)
   *         |                                |
   *     red1.get()                       red2.get()
   *          \                              /
   *           ──> (поздняя подписка) ──────>
   *             stream.combine([red1, red2])
   *          ([0, 10] -> [2, 14] ->)
   *   (опорный кадр [0, 10] сохраняется в окне MSG_ALIVE_TIME_MS + 1 запись)
   */
  test('Connecting with ret4 after full message queue from the same source', (done) => {
    const _ = async()
    const expected = [
      [/**/0, 10/**/],
      [/**/2, 14/**/],
      [/**/5, 20/**/],
    ]
    const queue1 = expected.values()
    const rc = stream.fromCbFn((cb) => {
      _(() => cb(2))
      _(() => cb(3))
    })
    const red1 = rc.reduce((acc, next) => acc + next, { local: 0 })
    const red2 = rc.reduce((acc, next) => acc + next * 2, { local: 10 })
    red1.get()
    red2.get()

    _(() => {
      stream
        .combine([red1, red2], ([v1, v2]) => [v1, v2])
        .get(({ value }) => expect(value).toEqual(queue1.next().value))
    })

    _(() => queue1.next().done && done())
  })

  /**
   * Граф зависимостей (синхронное построение ромба с общим источником без глитчей):
   *
   *                    rc (WSP: 2 -> 3)
   *                   /                \
   *   red1 (reduce: acc + next)       red2 (reduce: acc + next * 2)
   *          \                                /
   *           \                              /
   *            ──> stream.combine([red1, red2]) ──>
   *               ([0, 10] -> [2, 14] ->)
   */
  test('Connecting with ret4 from the same source', (done) => {
    const _ = async()
    const expected = [
      [/**/0, 10/**/],
      [/**/2, 14/**/],
      [/**/5, 20/**/],
    ]
    const queue1 = expected.values()
    const rc = stream.fromCbFn((cb) => {
      _(() => cb(2))
      _(() => cb(3))
    })
    const red1 = rc.reduce((acc, next) => acc + next, { local: 0 })
    const red2 = rc.reduce((acc, next) => acc + next * 2, { local: 10 })

    stream
      .combine([red1, red2], ([v1, v2]) => [v1, v2])
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })

    _(() => queue1.next().done && done())
  })

  /**
   * Граф зависимостей (оптимистичный ход и откат FAILURE через remote way + ReT4):
   *
   *   rc (WSP: -2 -> 3) ──────┬───────────────────────┐
   *         |                  |                       |
   *   red1 (reduce remote)     |                 red2 (reduce local: 10)
   *   (0 -> -2[PENDING]        |                 (10 -> 6 -> 16)
   *      -> 0[FAILURE] -> 3)   |                       |
   *         \                  v                      /
   *          \           mockBridge$.way()           /
   *           \      (req#1: FAILURE, req#2: SUCCESS)
   *            \                                   /
   *             ──> stream.combine([red1, red2]) <─
   *                 ([0, 10] -> [-2, 6] -> [0, 6] ->)
   */
  test('Cancel optimistic event with remote FAILURE rebase in diamond', (done) => {
    const _ = async()
    const expected = [
      [/**/0, 10/**/],
      [/**/-2, 6/**/],
      [/**/0, 6/**/],
      [/**/3, 16/**/],
    ]
    const queue1 = expected.values()

    const mockBridge$ = new Stream2((onrdy, ctr) => {
      let emitMsg = null
      const wsp = stream.fromCbFn((cb) => {
        emitMsg = cb
      })
      wsp.connect((internalWsp) => {
        onrdy(internalWsp)
      })
      ctr.link({
        handleCTR(req, data) {
          if (!data) return
          if (data.kind === 'SUBSCRIBE') {
            _(() => emitMsg({ kind: 'INIT', path: data.path, data: 0 }))
          } else if (data.kind === 'COORDINATE') {
            const status = data.data < 0 ? 'FAILURE' : 'SUCCESS'
            setTimeout(() => {
              emitMsg({
                kind: 'STATUS_UPDATE',
                path: data.path,
                sttmp: Date.now(),
                event: { id: data.event.id },
                status,
              })
            }, 10)
          }
        },
      })
    })

    const rc = stream.fromCbFn((cb) => {
      setTimeout(() => cb(-2), 15)
      setTimeout(() => cb(3), 30)
    })

    const red1 = rc.reduce((acc, next) => acc + next, {
      remote: mockBridge$.way({ path: 'score' }),
    })
    const red2 = rc.reduce((acc, next) => acc + next * 2, { local: 10 })

    stream
      .combine([red1, red2], ([v1, v2]) => [v1, v2])
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })

    setTimeout(() => queue1.next().done && done(), 80)
  })

  /**
   * Граф зависимостей (полная модель game.ts: local +
   * remote игроки в combineAll -> withlatest -> combine):
   *
   *   bridge$ ──> players$ ──> [p1$(local+remote), p2$(remote)] ──> combineAll() (allPaddles$)
   *                                                                        |         \
   *   tick$ (ups) ─────────────────────────────────────────────> withlatest([allPaddles$])
   *                                                                        |          |
   *                                                                     ball$         |
   *                                                                        \         /
   *                                                                   combine([allPaddles$, ball$])
   */
  test('game.ts full diamond topology with combineAll, withlatest and combine', (done) => {
    const _ = async()
    const results = []

    const bridge$ = stream.fromCbFn((cb) => {
      _(() => cb({ path: 'players', data: [/**/'p1', 'p2'/**/] }))
      _(() => cb({ path: 'p1', data: 200 }))
      _(() => cb({ path: 'p2', data: 200 }))
    })

    const makeWay = (path) => bridge$
      .filter((m) => m.path === path)
      .map((m) => m.data)

    const input$ = stream.fromCbFn(() => {})
    const moveStep$ = input$.filter((d) => d !== 0)
    const tick$ = stream.ups(20).store()

    const players$ = stream
      .emptyChannel()
      .reduce((_, next) => next, { remote: makeWay('players') })

    const cache = new Map()
    const getPaddle = (id) => {
      if (!cache.has(id)) {
        const src$ = id === 'p1' ? moveStep$ : stream.emptyChannel()
        const x$ = src$.reduce((acc, v) => acc + v, { remote: makeWay(id) })
        cache.set(id, x$.map((x) => ({ id, x })).store())
      }
      return cache.get(id)
    }

    const allPaddles$ = players$
      .map((ids) => ids.map(getPaddle))
      .store()
      .combineAll()

    const ball$ = tick$
      .withlatest([allPaddles$], ([tick, paddles]) => ({ tick, paddles }))
      .reduce((acc, { tick }) => tick, { local: 0 })

    const unsub = stream
      .combine([allPaddles$, ball$], ([paddles, ball]) => ({ paddles, ball }))
      .get(({ value }) => {
        results.push(value)
      })

    setTimeout(() => {
      unsub()
      expect(results.length).toBeGreaterThan(0)
      done()
    }, 120)
  })
})
