export type ColorId = 'gold' | 'amber' | 'berry' | 'chestnut' | 'cream'
export type ShapeTier = 'small' | 'medium' | 'large'
export type CellCoord = { row: number; col: number }
export type ShapeDef = { id: string; tier: ShapeTier; weight: number; color: ColorId; matrix: number[][]; rows: number; cols: number; cellCount: number; cells: CellCoord[] }

// id, weight, color, matrix rows separated by "/"
const make = (tier: ShapeTier, list: string): ShapeDef[] =>
  list.trim().split(/\s+/).map((entry) => {
    const [id, weight, color, rows] = entry.split(':')
    const matrix = rows.split('/').map((r) => [...r].map(Number))
    const cells = matrix.flatMap((r, row) => r.flatMap((v, col) => (v ? [{ row, col }] : [])))
    return { id, tier, weight: Number(weight), color: color as ColorId, matrix, rows: matrix.length, cols: matrix[0].length, cellCount: cells.length, cells }
  })

export const SHAPES: ShapeDef[] = [
  ...make('small', `dot_1x1:6:gold:1 bar_1x2:8:amber:11 bar_2x1:8:amber:1/1 sq_2x2:10:gold:11/11
    corner_3_tl:6:cream:11/10 corner_3_tr:6:cream:11/01 corner_3_bl:6:cream:10/11 corner_3_br:6:cream:01/11`),
  ...make('medium', `bar_1x3:10:amber:111 bar_3x1:10:amber:1/1/1 bar_1x4:7:berry:1111 bar_4x1:7:berry:1/1/1/1
    t4_up:3:chestnut:010/111 t4_down:3:chestnut:111/010 t4_left:3:chestnut:01/11/01 t4_right:3:chestnut:10/11/10
    l4_a:2:berry:10/10/11 l4_b:2:berry:01/01/11 l4_c:2:berry:11/10/10 l4_d:2:berry:11/01/01
    l4_e:2:berry:111/100 l4_f:2:berry:111/001 l4_g:2:berry:100/111 l4_h:2:berry:001/111
    s4_h:3:cream:011/110 z4_h:3:cream:110/011 s4_v:3:cream:10/11/01 z4_v:3:cream:01/11/10`),
  ...make('large', `bar_1x5:6:chestnut:11111 bar_5x1:6:chestnut:1/1/1/1/1 sq_3x3:7:gold:111/111/111
    rect_2x3:6:amber:111/111 rect_3x2:6:amber:11/11/11 big_l_tl:4:berry:111/100/100 big_l_tr:4:berry:111/001/001
    big_l_bl:4:berry:100/100/111 big_l_br:4:berry:001/001/111`),
]
