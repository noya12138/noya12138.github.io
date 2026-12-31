# 小岛生态沙盒：剩余工作路线图

原则：真实性优先；大道至简（必要机理一个不少，不为功能数量堆砌）；玩家仅施加外部干扰，所有生物自主活动。物理、生态与视觉共享同一状态，不能靠视觉动画伪造变化。保留原 2D 页面、noya 建筑及经典岛屿存档。

## 已有基础（不是完成真实世界的声明）

- Three.js WebGL2 GPU 渲染、Rapier 物理；固定步长与多频率系统，日历与天文辐射、多通道气象、局地水汽云降水。
- 地形径流、Green-Ampt 入渗、土壤热、水相变、含水层交换、池塘分层、池底渗漏及湍流蒸发；第19阶段引入非饱和根区水势与 Darcy 双向流。
- 现有水/热/碳/氮/磷等26项守恒审计；土壤微生物、苔藓、草本、树木、生物量死亡及凋落分解；鸭自主觅食与生存；水生微生物、藻类、浮游动物、小鱼及沉积碳。
- 多居民通勤、建筑材料老化、室内环境、避寒站、外部物品干扰、存档与 GPU 检查。
- 依然是加速的简化模型，未通过地点及物种的真实观测标定；守恒通过不是所有生态过程都准确。

## 按依赖实施（未完成）

| 顺序 | 工作 | 验收目标 |
| --- | --- | --- |
| 20（已完成独立试运行） | 扩岛空间契约与独立试运行 | 物理面积约1.74倍；保留3米网格、建筑/动物尺寸。扩大地形、导航、碰撞、光影、纹理、气象、水碳库存等同一尺度；新增坡地、雨水低洼地和林草。先保留经典岛存档，扩展岛独立存档。 |
| 21（本地完成） | 扩岛存档衔接与性能优化 | 原395格和native物理、生态、时间及历史通量保留，独立迁移至688格；新增地理库存可审计；GPU与原存档保留验证通过，精确溶质传输优化约12.4%。经典岛仍默认；四季短窗及迁移后30天通过。 |
| 22（本地完成） | 水文与地表演化 | 独立非饱和储水与迟滞、共享孔隙容量、两级水头驱动通量、溶质和冻融守恒；饱和渗出与7日湿地观测；27项守恒，四季、30天续跑通过。真实土壤分层与完整Richards方程仍属后续精度扩展，不强制水位。 |
| 23（本地完成） | 生境与群落演替 | 五类草本功能群、根区水氧资源竞争与真实休眠/耗尽死亡；独立休眠/可萌发种子C/N/P、亲本支付、区域自然传播、安全位点、腐烂还土；连续几何避障。四季及90→120天分段验证，修复落点后8天有5批种子和2株真实招募；未证明群落稳定。 |
| 24（本地完成） | 植物与微生物多样性 | 林草层、灌木、湿生植物，光/根系空间资源竞争、生长繁殖与自然扩散；微生物、菌类、苔藓、分解释放 C/N/P。树木倒伏/再生、水分限制、季节物候，不能用自动恢复代替真实生态过程。 |
| 25（本地完成） | 食物网与动物 | 在现有水生系统基础上引入有独立生物量/能量/生命周期的昆虫、蚯蚓、鸟类及更多适宜鱼类；摄食、排泄、死亡、迁移、繁殖、资源竞争、数量变化与生态位关联；不直接控制动物或强制维持种群。 |
| 26（本地完成） | 人类与物质循环 | 居民活动与环境交互，庭院/菜地、种植采收、建筑照料、储存与废弃物；合理消耗/外部输入和输出；完善材料水热交换、结构损坏、维护和长期老化。 |
| 27（本地完成） | 统一数值与空间性能 | 保持世界尺度、时钟与守恒；按区域/活跃度优化空间查找、GPU实例化、渲染LOD、多频率调度，先用剖析找瓶颈；独立试验并行，连续物理仿真仍确定性。 |
| 28（本地完成） | 降水与旱涝恢复 | 降水强度及雨带、根区供氧、耐旱耐涝与食物网恢复；同面积短周期对照与存档验证 |
| 29 (local complete) | Plant maintenance and carbon allocation | Calendar tissue respiration, construction cost and reserves; paired six-day audit passed; plant carbon retained 92.36%, woody water access and turf decline remain |
| 30 (local complete) | Canopy radiation and shared water uptake | Finite layered PAR interception and group root quotas; 59 checks and paired audits passed; lower absolute fixation reveals allometry/leaf-area mismatch |
| 31 (local complete) | Physical adult-tree allometry and leaf-area balance | Same initial W/C/N/P; realistic reference LAI, root fractions and wood allocation; 71 targeted checks and two paired audits passed; legacy storm-hollow test remains failing on both baselines |
| 32 (local complete) | Herb/juvenile canopy and physical root-zone oxygen | Same initial W/C/N/P; physical footprint and gas diffusion; 94 checks, 360 audits passed, storm-hollow fixture resolved; strong oxygen limitation exposed |
| 33 (local complete) | Actual respiration and oxygen demand | Actual belowground O2 stoichiometry and mineral N distribution; 133 checks and 360 audits pass, rain root O2 access rises 0.0385 to 0.3808 |
| 34 (local complete) | Canopy radiation, sensible and latent energy | Single light and pairwise heat budget; actual transpiration latent at leaves, 142 targeted checks and 480 audit samples passed |
| 35 (local complete) | Calendar tissue turnover and independent ecology validation | Actual litter C/N, 75 checks, 660 audits; equal-stock 14/8 class comparison does not establish a resilience advantage |
| 36 (local complete; experimental performance/stability limits) | Integrated geometry and acceptance | Shared tree bole geometry, 266 regression executions passed / 4 layout skips, 1,020 audit samples (28 accounts), deterministic persistence and hardware rendering passed; mosaic runs ~2 FPS headless and grass declines sharply; not deployed |

顺序可根据发现的物理瓶颈调整，必要时合并相近机制，避免重复实现和无价值测试。区域 20 到 21 的任务必须先解决存档兼容性，不能以静默重置旧岛作为迁移。

## 验证策略

- 普通改动：专项测试；物理改动：解析、边界/极端、四季独立短窗；耦合系统：30日连续。
- 用原始单位、真实外部参考、库存与各量的守恒检查；不以更好的生存率或更多植物作为正确性的唯一依据。
- 仅发布验收执行完整回归和730日连续仿真。性能测量使用实际硬件 GPU，独立测试有限并行，连续仿真保持确定性；及时退出专用浏览器。

Stage 36 closes the planned work locally. See README for the bounded 30-day acceptance, actual ecological results, and known remaining performance/field-validation limitations. The extended 730-day run was deliberately not repeated for this candidate.
