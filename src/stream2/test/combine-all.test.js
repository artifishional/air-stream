import { stream2 as stream } from '../stream.mjs'
import { async } from '../../utils.mjs'

const { describe, test, expect } = globalThis

describe('combine all', () => {
  test('simple this one lower stream', (done) => {
    const _ = async()
    const expected = [
      [10],
      [11],
    ]
    const queue1 = expected.values()
    const rc1In = stream
      .fromCbFn((cb) => {
        cb(10)
        _(() => cb(11))
      })
      .store()
    const rc1 = stream
      .fromCbFn((cb) => {
        _(() => cb([rc1In]))
      })
      .store()
    rc1.combineAll()
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })
    setTimeout(() => queue1.next().done && done())
  })

  test('this several lower streams', (done) => {
    const _ = async()
    const expected = [
      [10, 1],
      [20, 1],
      [20, 2],
    ]
    const queue1 = expected.values()
    const rc1In = stream
      .fromCbFn((cb) => {
        cb(10)
        _(() => cb(20))
      })
      .store()
    const rc2In = stream
      .fromCbFn((cb) => {
        cb(1)
        _(() => cb(2))
      })
      .store()
    const rc1 = stream
      .fromCbFn((cb) => {
        _(() => cb([rc1In, rc2In]))
      })
      .store()
    rc1.combineAll()
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })
    setTimeout(() => queue1.next().done && done())
  })

  test('update streams list with reT4 -> add new', (done) => {
    const _ = async()
    const expected = [
      [10],
      [20],
      [10, 1],
      [20, 1],
      [20, 2],
    ]
    const queue1 = expected.values()
    const rc1In = stream
      .fromCbFn((cb) => {
        cb(10)
        _(() => cb(20))
      })
      .store()
    rc1In.get()
    const rc2In = stream
      .fromCbFn((cb) => {
        cb(1)
        _(() => cb(2))
      })
      .store()
    rc2In.get()
    const rc1 = stream
      .fromCbFn((cb) => {
        _(() => cb([rc1In]))
        _(() => cb([rc1In, rc2In]))
      })
      .store()
    rc1.combineAll()
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })
    setTimeout(() => queue1.next().done && done())
  })

  test('async children stream', (done) => {
    const _ = async()
    const expected = [
      [10],
      // [20], locked
      [20, 1],
      [20, 2],
    ]
    const queue1 = expected.values()
    const rc1In = stream
      .fromCbFn((cb) => {
        cb(10) // 1
        _(() => cb(20)) // 4
      })
      .store()
    const rc2In = stream
      .fromCbFn((cb) => {
        _(() => cb(1)) // 5
        _(() => cb(2)) // 6
      })
      .store()
    const rc1 = stream
      .fromCbFn((cb) => {
        _(() => cb([rc1In])) // 2
        _(() => cb([rc1In, rc2In])) // 3
      })
      .store()
    rc1.combineAll()
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })
    setTimeout(() => queue1.next().done && done())
  })

  test('update streams list with reT4 -> del exs', (done) => {
    const _ = async()
    const expected = [
      [10, 1],
      [20, 1],
      [20, 2],
      [10],
      [20],
    ]
    const queue1 = expected.values()
    const rc1In = stream
      .fromCbFn((cb) => {
        cb(10)
        _(() => cb(20))
      })
      .store()
    rc1In.get()
    const rc2In = stream
      .fromCbFn((cb) => {
        cb(1)
        _(() => cb(2))
      })
      .store()
    rc2In.get()
    const rc1 = stream
      .fromCbFn((cb) => {
        _(() => cb([rc1In, rc2In]))
        _(() => cb([rc1In]))
      })
      .store()
    rc1.combineAll()
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })
    setTimeout(() => queue1.next().done && done())
  })

  test('array of streams from single src then combine', (done) => {
    const _ = async()
    const expected = [
      ['a1', 'b1'],
      ['a2', 'b2'],
    ]
    const queue1 = expected.values()
    const rc = stream
      .fromCbFn((cb) => {
        cb(new Map([['a', 'a1'], ['b', 'b1']]))
        _(() => cb(new Map([['a', 'a2'], ['b', 'b2']])))
      })
      .store()
    rc
      .kit()
      .map((list) => [...list.values()])
      .combineAll()
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })
    setTimeout(() => queue1.next().done && done())
  })

  test('empty list', (done) => {
    const expected = [
      [],
    ]
    const queue1 = expected.values()
    const rc = stream
      .fromCbFn((cb) => {
        cb(new Map())
      })
      .store()
    rc
      .kit()
      .map((list) => [...list.values()])
      .log()
      .combineAll()
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })
    setTimeout(() => queue1.next().done && done())
  })

  /**
   * Граф зависимостей (второй поток инициализируется раньше первого в combineAll):
   *
   *   rc1In (WSP -> store: _ -> 10 -> 20)    rc2In (WSP -> store: 1)
   *                    \                             /
   *                     \                           /
   *          rc1 (WSP -> store: [rc1In, rc2In])
   *                              |
   *                       rc1.combineAll()
   *                 (ожидаем [10, 1] ->,
   *                  но без rc1In в combined может выйти [EMPTY, 1])
   */
  test('second stream emits before first stream initializes', (done) => {
    const _ = async()
    const expected = [
      [/**/10, 1/**/],
      [/**/20, 1/**/],
    ]
    const queue1 = expected.values()
    const rc1In = stream
      .fromCbFn((cb) => {
        _(() => cb(10))
        _(() => cb(20))
      })
      .store()
    const rc2In = stream
      .fromCbFn((cb) => {
        cb(1)
      })
      .store()
    const rc1 = stream
      .fromCbFn((cb) => {
        cb([/**/rc1In, rc2In/**/])
      })
      .store()
    rc1.combineAll()
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })
    setTimeout(() => queue1.next().done && done())
  })

  /**
   * Граф зависимостей (дочерние RedWSP уже инициализированы до вызова combineAll):
   *
   *   rc1In (WSP -> store: 10)    rc2In (WSP -> store: 20)
   *              \                        /
   *               \                      /
   *        rc1 (WSP -> store: [rc1In, rc2In])
   *                        |
   *                 rc1.combineAll()
   *            (ожидаем [10, 20] сразу при подписке)
   */
  test('already initialized children streams before combineAll', (done) => {
    const expected = [
      [/**/10, 20/**/],
    ]
    const queue1 = expected.values()
    const rc1In = stream
      .fromCbFn((cb) => {
        cb(10)
      })
      .store()
    rc1In.get()
    const rc2In = stream
      .fromCbFn((cb) => {
        cb(20)
      })
      .store()
    rc2In.get()
    const rc1 = stream
      .fromCbFn((cb) => {
        cb([/**/rc1In, rc2In/**/])
      })
      .store()
    rc1.combineAll()
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })
    setTimeout(() => queue1.next().done && done())
  })

  /**
   * Граф зависимостей (общий источник src разветвляется на два remote-потока внутри combineAll):
   *
   *                        src (WSP: init1 -> init2)
   *                       /          |              \
   *             filter(players)   filter(p1)      filter(p2)
   *                 |                |                |
   *         reduce(remote)    reduce(remote)   reduce(remote)
   *          ([p1, p2])          (100)            (200)
   *                 |                \                /
   *            map([p1$, p2$])        \              /
   *                 \                  |            /
   *                  \                 |           /
   *                   ───────> combineAll() <──────
   *                       (ожидаем)
   */
  test('combineAll with shared source and async remote reducers', (done) => {
    const _ = async()
    const expected = [
      [/**/100, 200/**/],
    ]
    const queue1 = expected.values()

    const bridge$ = stream.fromCbFn((cb) => {
      _(() => cb({ path: 'players', data: [/**/'p1', 'p2'/**/] }))
      _(() => cb({ path: 'p1', data: 100 }))
      _(() => cb({ path: 'p2', data: 200 }))
    })

    const makeWay = (path) => bridge$
      .filter((m) => m.path === path)
      .map((m) => m.data)

    const players$ = stream
      .emptyChannel()
      .reduce((_, next) => next, { remote: makeWay('players') })

    const cache = new Map()
    const getPaddle = (id) => {
      if (!cache.has(id)) {
        cache.set(
          id,
          stream
            .emptyChannel()
            .reduce((acc, v) => acc + v, { remote: makeWay(id) })
            .store(),
        )
      }
      return cache.get(id)
    }

    players$
      .map((ids) => ids.map(getPaddle))
      .store()
      .combineAll()
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })

    setTimeout(() => queue1.next().done && done(), 50)
  })

  /**
   * Граф зависимостей (инициализация дочерних RedWSP в разных тиках после combineAll):
   *
   *   t=0ms:  players$ инициализируется ['p1', 'p2'] -> combineAll делает reConfigurate([p1$, p2$])
   *   t=10ms: p1$ получает INIT (100) -> шлет ReINIT в combineAll (p2$ еще не инициализирован!)
   *   t=20ms: p2$ получает INIT (200) -> шлет ReINIT в combineAll -> ожидаем [100, 200]
   */
  test('combineAll with children initializing in separate async ticks', (done) => {
    const _ = async()
    const expected = [
      [/**/100, 200/**/],
    ]
    const queue1 = expected.values()

    const bridge$ = stream.fromCbFn((cb) => {
      _(() => cb({ path: 'players', data: [/**/'p1', 'p2'/**/] }))
      setTimeout(() => cb({ path: 'p1', data: 100 }), 10)
      setTimeout(() => cb({ path: 'p2', data: 200 }), 20)
    })

    const makeWay = (path) => bridge$
      .filter((m) => m.path === path)
      .map((m) => m.data)

    const players$ = stream
      .emptyChannel()
      .reduce((_, next) => next, { remote: makeWay('players') })

    const cache = new Map()
    const getPaddle = (id) => {
      if (!cache.has(id)) {
        const x$ = stream
          .emptyChannel()
          .reduce((acc, v) => acc + v, { remote: makeWay(id) })
        cache.set(id, x$.map((x) => x).store())
      }
      return cache.get(id)
    }

    players$
      .map((ids) => ids.map(getPaddle))
      .store()
      .combineAll()
      .get(({ value }) => {
        expect(value).toEqual(queue1.next().value)
      })

    setTimeout(() => queue1.next().done && done(), 60)
  })
})
