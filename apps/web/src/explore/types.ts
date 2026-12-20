export type Stop = {
  label: string
  heading: string
  detail: string
  stats: [string, string][]
}

export type Chapter = {
  title: string
  intro: string
  stops: Stop[]
  draw: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    progress: number,
    turn: number,
    tilt: number,
  ) => void
}
