import WSP from './wsp.mjs'

const { describe, test, expect } = globalThis

describe('WSP.reCalcOriginWSPs', () => {
  test('root node returns itself and STATIC_LOCAL_WSP with count 1', () => {
    const src = WSP.create()
    const origins = src.originWSPs

    expect(origins.get(src)).toBe(1)
    expect(origins.get(WSP.STATIC_LOCAL_WSP)).toBe(1)
    expect(origins.size).toBe(2)
  })

  test('linear chain preserves single origin count', () => {
    const src = WSP.create()
    const a = WSP.create([src])
    const b = WSP.create([a])

    expect(b.originWSPs.get(src)).toBe(1)
  })

  test('diamond dependency counts shared origin twice', () => {
    const src = WSP.create()
    const a = WSP.create([src])
    const b = WSP.create([src])
    const comb = WSP.create([a, b])

    expect(comb.originWSPs.get(src)).toBe(2)
  })

  test('duplicate input stream counts shared origin twice', () => {
    const src = WSP.create()
    const a = WSP.create([src])
    const comb = WSP.create([a, a])

    expect(comb.originWSPs.get(src)).toBe(2)
  })

  test('independent origins each have count 1', () => {
    const src1 = WSP.create()
    const src2 = WSP.create()
    const comb = WSP.create([src1, src2])

    expect(comb.originWSPs.get(src1)).toBe(1)
    expect(comb.originWSPs.get(src2)).toBe(1)
  })

  /**
   * Граф зависимостей (вложенный ромб с configurable-узлами):
   *
   *                     src  (originWSPs: { src: 1 })
   *                    / | \
   *                   /  |  \
   *                  a   b   c   (каждый имеет originWSPs: { src: 1 })
   *                   \ /    |
   *                  comb1   |   (configurable: true)
   *                    |     |   comb1.originWSPs: { comb1: 0, src: 2 }
   *                     \   /
   *                     comb2    (configurable: true)
   *                              comb2.originWSPs: { comb2: 0, comb1: 1, src: 2 }
   *
   * Пояснение подсчета в comb2:
   * - у comb2 ровно 2 прямых входа: comb1 и c;
   * - в обоих входах присутствует ключ src -> comb2 получает { src: 2 };
   * - в comb1 присутствует ключ самого comb1 -> comb2 получает { comb1: 1 }.
   */
  test('nested diamond with configurable combine node', () => {
    const src = WSP.create()
    const a = WSP.create([src])
    const b = WSP.create([src])
    const c = WSP.create([src])

    // comb1 имеет configurable: true (как в WSP.merge / extendedCombine)
    const comb1 = WSP.create([a, b], null, { configurable: true })
    const comb2 = WSP.create([comb1, c], null, { configurable: true })

    // По вашей текущей логике (подсчет прямых входов, ведущих к src):
    // в comb2 входят comb1 (1) и с (1) -> итого 2
    expect(comb2.originWSPs.get(src)).toBe(2)
    expect(comb2.originWSPs.get(comb1)).toBe(1)
  })
})
