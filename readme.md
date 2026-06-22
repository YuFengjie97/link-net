# link-net


![preview](./docs/1.png)

> 主要思路来自https://threejs.org/examples/#webgpu_tsl_vfx_linkedparticles

storageBufferAttribute感觉只是对赋值更方便了.
如果不使用他,就得这么做
- 创建attribute
- 将attribute的值传递给instanceArray这种buffer
- 计算节点计算,更新buffer
- 然后在positionNode中通过索引获取buffer的元素
这样做确实有点麻烦

用SBA,创建的bufferAttribute是跟属性直接绑定在一起的,如果要在gpu计算节点中写入,需要再包一层storage,顶点可以自动更新,不需要自己算索引值

关于link
- 是个平面
- geo是个bufferGeometry,需要自定义
- 一个link,是一个平面,4个点
- 设置点索引(三角面的点的索引值)[0, 2, 1,  2, 3, 1]
- 点云中的一个点,对应两个link,在计算节点中要找距离最近的点和次近的点
- 关于link的life,我一开始是取两个端点的life的最小值,发现这样fade很突兀,如果是静止的还好,如果运动,连接到最近点的动作是瞬间完成,life到1,渐渐隐藏,就做不到了.就算是静止,两端点的较小life可能就不会到1.后来干脆直接以起点生命判断,但是这样,运动的时候,最近点的突然链接也做不到fade
- 关于link的朝向和挤出,通过起点终点获取link方向,以中点到相机为法向,然后cross(dir, nor)得到切线,然后端点沿切线挤出,这样就能得到永远面向相机的线条了