import { layerDrawn } from '@/components/journeys/flight';

/** Every picture of the layer has come on screen and been drawn there, under fake timers: a tap that waited for them sets off. `of`: the layer they are of (`layerKey`), when it is not the one in flight. */
export function picturesDrawn(of?: string) {
  for (const part of ['place', 'back', 'shade', 'frame']) layerDrawn(part, of);
  jest.advanceTimersByTime(40);
}
