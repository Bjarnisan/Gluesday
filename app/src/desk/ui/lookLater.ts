/** So long until work that is done only while nothing else wants the page looks again whether that is so. */
const LOOK_MS = 60;
/**
 * That look: by a timer, and a screen frame is asked for only once it is so. Asked for at every frame instead, the browser made a picture of the
 * whole page each time, for nothing: four of five in a row of steps of a slider.
 */
export function lookLater(job: { raf: number; timer?: ReturnType<typeof setTimeout> }, calm: () => boolean, go: () => void): void {
  job.timer = setTimeout(() => {
    if (calm()) job.raf = requestAnimationFrame(go);
    else lookLater(job, calm, go);
  }, LOOK_MS);
}
