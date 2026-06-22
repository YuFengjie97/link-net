import { abs, attribute, cameraPosition, cos, cross, deltaTime, dot, float, Fn, fract, fwidth, hash, hue, If, instancedArray, instanceIndex, Loop, max, min, mix, mx_fractal_noise_vec3, mx_noise_float, mx_noise_vec3, normalLocal, normalView, PI, PI2, positionLocal, pow, rotate, sign, sin, smoothstep, step, storage, texture, time, transformedNormalView, uniform, uv, varying, vec2, vec3, vec4 } from "three/tsl"
import * as THREE from "three/webgpu"

import {renderer, scene, uCameraPosition} from '@/world/scene'
import { emitter } from "@/utils/emitter"
import { gui } from "@/utils/guiPane"





export default async function LinkNet(){
  const COL = uniform(new THREE.Color(0x97eb53))
  const linkWidth = uniform(.03)

  const noiseScale = uniform(.4)
  const noiseSpeed = uniform(.03)
  const lifeSpeed = uniform(.03)

  const PointCount = 4000


  const loader = new THREE.TextureLoader()
  const tex = await loader.loadAsync(import.meta.env.BASE_URL + 'img/star_09.png')
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter


  const pointPosBuffer = instancedArray(PointCount, 'vec3')
  const lifeArr = new Float32Array(PointCount)
  for(let i=0;i<PointCount;i++){
    lifeArr[i] = Math.random()
  }
  const pointLifeBuffer = instancedArray(lifeArr, 'float')
  const pointGeo = new THREE.PlaneGeometry(1,1,1,1)

  const updatePoint = Fn(() => {
    const idx = float(instanceIndex)

    const n = (mx_noise_vec3(vec2(idx.add(.51).mul(noiseScale).mul(.1), time.mul(noiseSpeed))))
    const dir = n.normalize()
    const pos = dir.mul(10).add(n.mul(4))
    pointPosBuffer.element(idx).assign(pos)

    const life = pointLifeBuffer.element(idx)
    life.addAssign(deltaTime.mul(lifeSpeed))
    If(life.greaterThan(1), () => {
      life.assign(fract(life))
    })

  })().compute(PointCount)
  emitter.on('animate', () => {
    renderer.compute(updatePoint)
  })

  const pointMat = new THREE.PointsNodeMaterial()
  pointMat.positionNode = pointPosBuffer.toAttribute()
  pointMat.size = 1.
  pointMat.transparent = true
  pointMat.depthWrite = false
  pointMat.blending = THREE.AdditiveBlending
  pointMat.colorNode = Fn(() => {
    const uv2 = uv().sub(.5)
    const rot = rotate(uv2, time).add(.5)
    const d = texture(tex, rot).r

    const life = pointLifeBuffer.element(instanceIndex)
    const fade = smoothstep(0, .1, life).mul(smoothstep(1, .9, life))

    return vec4(
      hue(COL, life.mul(4))        
      .mul(fade.add(.02).mul(.6)),
      d)
  })()


  const points = new THREE.InstancedMesh(pointGeo, pointMat, PointCount)
  points.instanceMatrix.setUsage( THREE.DynamicDrawUsage );
  points.frustumCulled = false
  points.renderOrder = 0
  scene.add(points)



  {
    const LinkCount = PointCount * 2 // 一个点会延申处两条link,分别到最近和次近的点
    
    const geo = new THREE.BufferGeometry()
    const linkVertex32Arr = new Float32Array(LinkCount * 4 * 3) // 一条link是一个平面,4个点,顶点位置是vec3
    const linkVertexSBA = new THREE.StorageBufferAttribute(linkVertex32Arr, 3)
    geo.setAttribute('position', linkVertexSBA)

    const linkLife32Arr = new Float32Array(LinkCount * 4) // 一条link是一个平面,4个点,顶点life是float
    const linkLifeSBA = new THREE.StorageBufferAttribute(linkLife32Arr, 1)
    geo.setAttribute('life', linkLifeSBA)

    const lifeAttr = attribute('life', 'float')

    const linkVertexBuffer = storage(linkVertexSBA, 'vec3', 4)
    const linkLifeBuffer = storage(linkLifeSBA, 'float', 1)

  


    // 设置顶点索引
    // const indices = [0, 2, 1,  2, 3, 1]; // 构造平面的顶点索引顺序
    const indices = []
    for(let i=0;i<LinkCount;i++){
      const i4 = i*4
      const inds = [0,2,1,2,3,1].map(item => i4+item)
      indices.push(...inds)
    }
    geo.setIndex(indices)


    /**
     * 
     * @param linkId 当前点对应的一条link
     * @param start 当前点的位置
     * @param end 距离当前点最近/次近的位置
     */
    const extrudLink = (linkId: THREE.Node<'float'>, start: THREE.Node<'vec3'>, end: THREE.Node<'vec3'>) => {
      // 获取link片面的挤出方向
      const dir = start.sub(end)
      const cen = start.add(end).div(2)
      const nor = uCameraPosition.sub(cen).normalize()
      const tan = cross(dir, nor).normalize()

      // 当前link平面的4个点的索引
      const pInd1 = linkId.mul(4)
      const pInd2 = linkId.mul(4).add(1)
      const pInd3 = linkId.mul(4).add(2)
      const pInd4 = linkId.mul(4).add(3)

      linkVertexBuffer.element(pInd1).assign(start.add(tan.mul(linkWidth)))
      linkVertexBuffer.element(pInd2).assign(start.add(tan.mul(linkWidth).negate()))
      
      linkVertexBuffer.element(pInd3).assign(end.add(tan.mul(linkWidth)))
      linkVertexBuffer.element(pInd4).assign(end.add(tan.mul(linkWidth).negate()))
    }




    const udpateLife = (linkId: THREE.Node<'float'>, p1Ind : THREE.Node<'float'>, p2Ind: THREE.Node<'float'>) => {

      const p1Life = pointLifeBuffer.element(p1Ind)
      const p2Life = pointLifeBuffer.element(p2Ind)
      // const life = min(p1Life, p2Life)
      const life = p1Life
      linkLifeBuffer.element(linkId.mul(4).add(0)).assign(life)
      linkLifeBuffer.element(linkId.mul(4).add(1)).assign(life)
      linkLifeBuffer.element(linkId.mul(4).add(2)).assign(life)
      linkLifeBuffer.element(linkId.mul(4).add(3)).assign(life)
    }

    // 每个点会有两条link延申到最近邻居点和次近邻居点
    const update = Fn(() => {
      const idx = float(instanceIndex).toVar()
      // 当前link的起点
      const pos = pointPosBuffer.element(idx).toVar()
      // 距离pos最近的点
      const cloestDist1 = float(100000)
      const cloestPos1 = vec3(0)
      const cloestInd1 = float(0)
      // 距离pos次近的点
      const cloestDist2 = float(100000)
      const cloestPos2 = vec3(0)
      const cloestInd2 = float(0)

      Loop(PointCount, ({i}) => {
        
        // 不与自己比较
        If(i.notEqual(instanceIndex), () => {
          
          const posNei = pointPosBuffer.element(i).toVar()
          const dist = pos.sub(posNei).lengthSq()

          // If(dist.lessThan(linkMaxDist), () => {
            If(dist.lessThan(cloestDist1), () => {
              cloestDist1.assign(dist)
              cloestPos1.assign(posNei)
              cloestInd1.assign(i)
            })
            .ElseIf(dist.lessThan(cloestDist2), () => {
              cloestDist2.assign(dist)
              cloestPos2.assign(posNei)
              cloestInd2.assign(i)
            })
          // })
        })
      })

      const linkId1 = idx.mul(2)
      const linkId2 = idx.mul(2).add(1)

      udpateLife(linkId1, idx, cloestInd1)
      udpateLife(linkId2, idx, cloestInd2)

      extrudLink(linkId1, pos, cloestPos1)
      extrudLink(linkId2, pos, cloestPos2)
    })().compute(PointCount)

    emitter.on('animate', () => {
      renderer.compute(update)
    })



    const mat = new THREE.MeshBasicMaterial()
    mat.side = THREE.DoubleSide
    mat.transparent = true
    pointMat.transparent = true
    pointMat.depthWrite = false
    pointMat.blending = THREE.AdditiveBlending

    mat.colorNode = Fn(() => {
      const life = lifeAttr.toVar()

      const col = hue(COL, life.mul(4)).mul(2)
      return col
    })()
    mat.opacityNode = Fn(() => {
      const life = lifeAttr.toVar()
      // @ts-ignore
      const fade = smoothstep(0, .3, life).mul(smoothstep(1., .7, life))
      return fade
    })()


    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.renderOrder = 1
    scene.add(mesh)


    gui.addColor(COL, 'value').name('COL').onChange(v => {
      console.log(v.getHexString());
    })
    gui.add(linkWidth, 'value', .01, .1, .01).name('linkWidth')
  
    gui.add(noiseScale, 'value', 0.01, 1.5, .01).name('noiseScale')
    gui.add(noiseSpeed, 'value', 0.0, .2, .01).name('noiseSpeed')
  
  }

}