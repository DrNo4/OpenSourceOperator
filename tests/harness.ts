import * as T from 'three'
import { Mesh, Scene, PerspectiveCamera, Vector3 } from 'three'
import R from '@dimforge/rapier3d-compat'
import { Sandbox } from '../src/sandbox'

export { Mesh, Scene, Vector3 as V, R, T }
export async function createSandbox() {
  await R.init()
  return new Sandbox(new Scene(), new PerspectiveCamera())
}
