/** A piece's shape: how big a one it is, how often it comes, and its squares as [row, column]. Its picture is its name. */
export type Shape = { id: string; size: 'small' | 'medium' | 'large'; weight: number; rows: number; cols: number; squares: [number, number][] }

const shapes = (size: Shape['size'], pictures: Record<string, number>): Shape[] =>
  Object.entries(pictures).map(([id, weight]) => {
    const rows = id.split('/')
    return { id, size, weight, rows: rows.length, cols: rows[0].length, squares: rows.flatMap((row, r) => [...row].flatMap((c, col): [number, number][] => (c === '#' ? [[r, col]] : []))) }
  })

export const SHAPES: Shape[] = [
  ...shapes('small', { '#': 6, '##': 8, '#/#': 8, '##/##': 10, '##/#.': 6, '##/.#': 6, '#./##': 6, '.#/##': 6 }),
  ...shapes('medium', {
    '###': 10, '#/#/#': 10, '####': 7, '#/#/#/#': 7,
    '.#./###': 3, '###/.#.': 3, '.#/##/.#': 3, '#./##/#.': 3,
    '#./#./##': 2, '.#/.#/##': 2, '##/#./#.': 2, '##/.#/.#': 2, '###/#..': 2, '###/..#': 2, '#../###': 2, '..#/###': 2,
    '.##/##.': 3, '##./.##': 3, '#./##/.#': 3, '.#/##/#.': 3,
  }),
  ...shapes('large', { '#####': 6, '#/#/#/#/#': 6, '###/###/###': 7, '###/###': 6, '##/##/##': 6, '###/#../#..': 4, '###/..#/..#': 4, '#../#../###': 4, '..#/..#/###': 4 }),
]
