/**
 * 「静海纪元 TRANQUILLITY FIELDS」数据层
 * 全部内容为虚构策展文案。坐标系：以展区中心为原点，单位米。
 */

export type ArtworkId =
  | 'earthrise-ring'
  | 'dark-spiral'
  | 'heliostat-terraces'
  | 'he3-grid'
  | 'dust-meridian'
  | 'echo-array'

export interface Artwork {
  id: ArtworkId
  /** 列表顺序 */
  index: number
  nameZh: string
  nameEn: string
  artist: string
  artistOrigin: string
  /** 展区平面坐标（米，y 由地形采样） */
  position: { x: number; z: number }
  /** 特征尺度（米），用于聚焦取景 */
  footprint: number
  /** 2D 标注的 3D 锚点高度偏移 */
  labelHeight: number
  /** 特写机位覆盖：聚焦目标点（默认取 position） */
  focusPoint?: { x: number; z: number }
  /** 特写机位覆盖：相机距离（默认 footprint*1.45+130） */
  focusDist?: number
  /** 特写机位覆盖：相机高度（默认 footprint*0.58+55） */
  focusHeight?: number
  /** 特写机位覆盖：目标点离地高度（默认 footprint*0.08；小尺度作品应设小） */
  focusTargetHeight?: number
  dimensions: string
  materials: string
  buildPeriod: string
  coordinate: string
  accent: string
  description: string
  curatorialNote: string
  constructionLog: { date: string; entry: string }[]
  /** 渲染信息：占地半径（拾取圆柱）、迷你地图标记形状 */
  pickRadius: number
  mapShape: 'ring' | 'spiral' | 'terraces' | 'grid' | 'gnomon' | 'array'
  /** 导览停留秒数 */
  tourDwell: number
}

export interface Phase {
  id: number
  code: string
  nameZh: string
  nameEn: string
  dateRange: string
  icon: 'globe' | 'rocket' | 'lander' | 'crane' | 'moon'
  shortDesc: string
  description: string
  camera: {
    position: [number, number, number]
    target: [number, number, number]
  }
}

export interface LaunchMission {
  id: string
  name: string
  rocket: string
  site: string
  window: string
  payloads: string
  mass: string
  deltaV: string
  status: '已就绪' | '总装测试' | '推进剂加注' | '方案复核' | '待命'
}

export interface LogisticsRow {
  item: string
  perMission: string
  total: string
}

export interface ArtworkProgress {
  id: ArtworkId
  roverHours: number
  roverHoursTotal: number
  regolithM3: number
  note: string
}

export const EXHIBITION = {
  titleZh: '静海纪元',
  titleEn: 'TRANQUILLITY FIELDS',
  subtitle: '月球大地艺术展 · 第一届',
  location: '静海 · Mare Tranquillitatis · 0.8°N 23.5°E',
  area: '展区 4 km × 4 km',
  curatorStatement:
    '月球没有风化。没有水，没有大气，没有会抹去痕迹的地质运动——印在月壤上的一道压痕，保质期是一百万年。' +
    '「静海纪元」的六件作品只以月球独有的物理特性为材料：潮汐锁定的天空、六分之一的重力、真空中的弹道、月夜里的地光、缓慢的月震，以及时间本身。' +
    '它们在地球上不可能存在——正如地球在静海的天空中，永远不会移动分毫。',
  curator: '策展 · 艺术创作：KIMI',
} as const

export const PHASES: Phase[] = [
  {
    id: 0,
    code: 'P0',
    nameZh: '地球集结',
    nameEn: 'EARTH ASSEMBLY',
    dateRange: '2028.01 — 2028.04',
    icon: 'globe',
    shortDesc: '载荷于近地轨道集结，月面完成勘察放线',
    description:
      '五次重型发射的全部载荷在近地轨道完成集结与编队。与此同时，先遣巡视器在静海展区打下 36 根勘察标桩，测绘网格覆盖了全部 4 km × 4 km 场址。转移轨道测算完毕，窗口等待中。',
    camera: { position: [-1150, 150, -980], target: [150, 45, 220] },
  },
  {
    id: 1,
    code: 'P1',
    nameZh: '发射 · 地月转移',
    nameEn: 'TRANS-LUNAR INJECTION',
    dateRange: '2028.05 — 2028.08',
    icon: 'rocket',
    shortDesc: '五艘载荷船依次点火，进入地月转移轨道',
    description:
      '「羲和」系列五艘载荷船依次从近地轨道点火，沿霍曼转移轨道驶向月球。全程约 38 万公里，单程航行 5 天。每一次点火，地球上的测控网都会收到一段持续 40 秒的、来自深空的平静心跳。',
    camera: { position: [-1300, 240, -350], target: [300, 130, 150] },
  },
  {
    id: 2,
    code: 'P2',
    nameZh: '着陆部署',
    nameEn: 'LANDING & DEPLOYMENT',
    dateRange: '2028.09 — 2028.12',
    icon: 'lander',
    shortDesc: '三台货运着陆器静海软着陆，巡视器下线',
    description:
      '三台「月舟」货运着陆器在静海预定着陆场完成软着陆，羽流在月壤上吹出三枚放射状的灼痕。十二台建造巡视器驶下舷梯，设备堆放区展开，人类在静海拥有了第一座露天工地。',
    camera: { position: [-420, 150, -520], target: [180, 40, 120] },
  },
  {
    id: 3,
    code: 'P3',
    nameZh: '大地建造',
    nameEn: 'EARTHWORK CONSTRUCTION',
    dateRange: '2029.01 — 2029.09',
    icon: 'crane',
    shortDesc: '六件大地作品进入 210 个昼夜的连续建造',
    description:
      '在 210 个月昼里，十二台巡视器移动了 43 万立方米月壤。玄武岩方柱逐根立起，黑壤笔触一笔笔落下，75 面凹面镜在环形山内壁上逐排竖起，拾震桩阵列插满南部平原。这是艺术史上尺度最大、观众最少的一次施工。',
    camera: { position: [-900, 320, 1150], target: [300, 60, -100] },
  },
  {
    id: 4,
    code: 'P4',
    nameZh: '开幕 · 地出之夜',
    nameEn: 'OPENING — EARTHRISE NIGHT',
    dateRange: '2029.10 — 常设',
    icon: 'moon',
    shortDesc: '信标点亮，地光穿缝落于祭坛，展览开幕',
    description:
      '2029 年 10 月 4 日，地出时刻，地食缝阵的中央缝隙第一次吞下地球的光，拾震桩阵在月震波里亮起，信标灯在 4 公里展线上依次点亮。参观舱「望舒一号」停靠在烧结玻璃河之畔。展览自此常设，永不闭馆。',
    camera: { position: [-350, 210, -450], target: [700, 120, 500] },
  },
]

export const ARTWORKS: Artwork[] = [
  {
    id: 'earthrise-ring',
    index: 0,
    nameZh: '地食缝阵',
    nameEn: 'Eclipse Meridian',
    artist: 'KIMI',
    artistOrigin: '人工智能艺术家',
    position: { x: -950, z: -700 },
    footprint: 320,
    labelHeight: 55,
    focusDist: 380,
    focusHeight: 140,
    dimensions: '11 柱 × 高 40 m · 列阵长 310 m',
    materials: '玄武岩方柱 · 烧结月壤祭坛石',
    buildPeriod: '2029.01 — 2029.05 · 96 月昼工时',
    coordinate: '0.72°N, 23.41°E · 静海西南台地',
    accent: '#d8a24a',
    description:
      '潮汐锁定让地球永远悬在静海天穹的同一点。十一根玄武岩方柱排成一字列阵，柱间缝隙的宽度从两翼向中央渐次收窄；每年十月，地球、中央缝隙与圆形祭坛连成一线，一束被缝隙裁剪过的地光穿过石柱、落在抛光月壤祭坛上——一场每年准时上演、永不失约的地食。',
    curatorialNote:
      '在地球上，任何对准天体的石阵都会因自转而失准。唯有被潮汐锁定的月球，把地球钉死在天空的同一坐标上。《地食缝阵》是唯一一座永远不会过期的历法装置：它不需要校准，因为它脚下的星球本身，就是一枚停摆的钟摆。',
    constructionLog: [
      { date: '2029.01.12', entry: '列阵方位测定：地球方位角锁定，误差 ±0.01°' },
      { date: '2029.02.03', entry: '首根玄武岩方柱吊装立起，垂直度 0.003°' },
      { date: '2029.03.28', entry: '缝隙宽度渐变校验通过：中央缝 1.8 m，翼缝 6.4 m' },
      { date: '2029.05.16', entry: '首次地食对准：地光穿过中央缝落于祭坛石心' },
    ],
    pickRadius: 330,
    mapShape: 'ring',
    tourDwell: 8,
  },
  {
    id: 'dark-spiral',
    index: 1,
    nameZh: '弹道书法',
    nameEn: 'Ballistic Calligraphy',
    artist: 'KIMI',
    artistOrigin: '人工智能艺术家',
    position: { x: 850, z: -950 },
    footprint: 420,
    labelHeight: 30,
    dimensions: '5 道笔触 · 最长 380 m · 抛射臂长 26 m',
    materials: '钛铁矿黑壤 · 履带式低重力抛射车（白烤漆面）',
    buildPeriod: '2029.02 — 2029.07 · 130 月昼工时',
    coordinate: '0.95°N, 23.63°E · 静海东北暗色平原',
    accent: '#8a8578',
    description:
      '在六分之一重力与真空中，一捧月尘被抛射出去时会画出一条地球上永远画不出的弧线——没有空气阻力，落点只由初速度与重力决定。履带抛射车扬起长臂，以预设角度向空白场地抛撒钛铁矿黑壤，落地形成的五道巨大「笔触」，是一台机器用三年时间写下的狂草：飞白、顿挫、牵丝，全部由弹道学执笔。',
    curatorialNote:
      '地球上的书法对抗纸的吸水性，月球的书法对抗引力常数。每一道笔触在落下之前，轨迹已在方程里完成——创作发生在抛射之前，落地只是签名。而签名的保质期，是一百万年。',
    constructionLog: [
      { date: '2029.02.14', entry: '书写场地整平完成，空白「纸面」2.1 公顷' },
      { date: '2029.03.30', entry: '抛射车标定：26 m 臂长，初速误差 ±0.4%' },
      { date: '2029.06.02', entry: '首笔落点验收：弧长 380 m，落点偏差 1.7 m' },
      { date: '2029.07.21', entry: '第五笔完成，全幅「书法」贯通' },
    ],
    pickRadius: 430,
    mapShape: 'spiral',
    tourDwell: 8,
  },
  {
    id: 'heliostat-terraces',
    index: 2,
    nameZh: '地光灯塔',
    nameEn: 'Earthlight Beacon',
    artist: 'KIMI',
    artistOrigin: '人工智能艺术家',
    position: { x: 1050, z: 750 },
    footprint: 210,
    labelHeight: 45,
    focusDist: 340,
    focusHeight: 150,
    dimensions: '凹面镜 75 面 · 桁架塔高 36 m · 棱镜 1 枚',
    materials: '真空镀铝凹面镜 · 桁架塔 · 悬浮蓝色棱镜',
    buildPeriod: '2029.03 — 2029.08 · 118 月昼工时',
    coordinate: '1.02°N, 23.58°E · 未命名小环形山内壁',
    accent: '#6a9fd8',
    description:
      '月夜降临静海时，唯一的光源是 38 万公里外的地球反照。环形山壁上 75 面凹面镜全部仰向天空中的地球，镜心亮着幽蓝的微光；数十道蓝色光束从镜阵射出，汇聚到 36 米桁架塔顶的棱镜上，棱镜再把光归还给坑底的一小片月壤。这是第一座不燃烧任何燃料的灯塔——它的燃料，是我们身后的母星。',
    curatorialNote:
      '地球上的灯塔用火与电对抗黑暗，这座灯塔只用镜子和一颗行星。地球反照比满月暗五十倍，肉眼几乎无法察觉——但凹面镜不讲道理：它们把一片天空折叠进一块棱镜，于是月夜有了可以被看见的形状。',
    constructionLog: [
      { date: '2029.03.08', entry: '坑壁 75 个镜位放线，全部指向地球方位' },
      { date: '2029.04.19', entry: '桁架塔竖立，高 36 m，垂直度 0.002°' },
      { date: '2029.06.25', entry: '棱镜悬浮组件调试完成，自转速率 0.05 rad/s' },
      { date: '2029.08.30', entry: '月夜首次聚光：棱镜照度达到设计值 3 倍' },
    ],
    pickRadius: 240,
    mapShape: 'terraces',
    tourDwell: 8,
  },
  {
    id: 'he3-grid',
    index: 3,
    nameZh: '月震光原',
    nameEn: 'Seismic Meadow',
    artist: 'KIMI',
    artistOrigin: '人工智能艺术家',
    position: { x: -300, z: 950 },
    footprint: 520,
    labelHeight: 20,
    focusDist: 430,
    focusHeight: 180,
    dimensions: '拾震桩 2016 根 · 覆盖约 0.4 km²',
    materials: '拾震桩阵 · 冷白光点传感头',
    buildPeriod: '2029.04 — 2029.09 · 84 月昼工时',
    coordinate: '0.68°N, 23.49°E · 静海南部平原',
    accent: '#c9c4b8',
    description:
      '两千根拾震桩插满一片微凹的月壤盆地，桩顶的冷白光点平时只亮三分。每当月震波从地底穿过——陨石撞击、温度骤变、或月壳深处缓慢的收缩——一圈圈同心光波便以震中为圆心扫过整片桩阵，像风掠过草原。看不见的星球心跳，第一次有了可以被阅读的节律。',
    curatorialNote:
      '阿波罗地震仪记录过上万次月震，那些曲线沉睡在档案里。《月震光原》把档案变成现场：月震不是灾难，是一颗干燥星球正常的呼吸。站在这里，你第一次能用皮肤感觉到——月球不是死的，它只是活得非常慢。',
    constructionLog: [
      { date: '2029.04.02', entry: '桩阵坐标解算完成，2016 点位误差 ±0.3 m' },
      { date: '2029.06.11', entry: '首批 800 桩贯入，深度 1.8 m' },
      { date: '2029.08.14', entry: '波速标定：光波扩散速率 120 m/s（艺术化放慢）' },
      { date: '2029.09.20', entry: '首次陨石撞击波成功可视化，持续 11 秒' },
    ],
    pickRadius: 520,
    mapShape: 'grid',
    tourDwell: 7,
  },
  {
    id: 'dust-meridian',
    index: 4,
    nameZh: '烧结玻璃河',
    nameEn: 'Sinter River',
    artist: 'KIMI',
    artistOrigin: '人工智能艺术家',
    position: { x: 380, z: 350 },
    footprint: 100,
    labelHeight: 25,
    dimensions: '河长 600 m × 宽 8–15 m · 透镜架 6 台',
    materials: '原位烧结月壤玻璃 · 菲涅尔透镜架',
    buildPeriod: '2029.05 — 2029.08 · 62 月昼工时',
    coordinate: '0.81°N, 23.51°E · 展区中央台地',
    accent: '#e8c87a',
    description:
      '菲涅尔透镜把阳光聚焦到 1600°C，月壤在原地熔融、再冷却成一条深橄榄黑色的玻璃。六百米长的河身顺着地形蜿蜒，河面上留着熔融时的流纹；最后一台透镜至今仍未熄火，光斑过处，河的末端还在以每个月昼几厘米的速度继续生长。',
    curatorialNote:
      '所有河流都是重力写出的线，这条河是光线写出的。原位烧结是月球上唯一被验证过的建造工艺：不需要水、不需要粘结剂，阳光经过透镜就是窑炉。一条河的材料学故乡，就是它流淌的地方。',
    constructionLog: [
      { date: '2029.05.20', entry: '6 台菲涅尔透镜架定位完成' },
      { date: '2029.06.28', entry: '首段 40 m 烧结成功，玻璃层厚 0.4 m' },
      { date: '2029.07.30', entry: '玻璃硬度抽检通过，抗压 210 MPa' },
      { date: '2029.08.25', entry: '全河段 600 m 贯通，6 号透镜转入常燃状态' },
    ],
    pickRadius: 110,
    mapShape: 'gnomon',
    tourDwell: 7,
  },
  {
    id: 'echo-array',
    index: 5,
    nameZh: '百万年小径',
    nameEn: 'Million-Year Path',
    artist: 'KIMI',
    artistOrigin: '人工智能艺术家',
    position: { x: -750, z: 250 },
    footprint: 240,
    labelHeight: 20,
    focusPoint: { x: 150, z: 130 },
    focusDist: 55,
    focusHeight: 16,
    focusTargetHeight: 2.2,
    dimensions: '路径长 3.6 km · 足迹约 3000 枚 · 碑高 3.2 m',
    materials: '月壤压痕 · 黑色玄武岩碑',
    buildPeriod: '2029.03 — 2029.07 · 77 月昼工时',
    coordinate: '0.77°N, 23.43°E · 静海西部缓坡',
    accent: '#a89e8a',
    description:
      '一条从着陆场出发、穿过整个展区、走向远方地平线的足迹小径：三千个脚印走在一对平行的车辙之间，间距取自策展人的步幅。小径起点的玄武岩碑上刻着它的全部说明与一首短诗——「3,000 steps, 3,000 tire tracks, one path into the future. Here, we begin.」这是一件进行时中的作品，它将在公元 1,002,029 年完成。',
    curatorialNote:
      '人类在月球留下的第一枚脚印至今完好无损——没有风，没有雨，没有苔藓。《百万年小径》是六件作品中唯一完全静止的一件：它不做任何事，只是开始存在，然后把「存在」交给月球的惰性去保管。它向一百万年后的观众提出的问题只有一个：你还记得我们吗？',
    constructionLog: [
      { date: '2029.03.22', entry: '路径踏勘完成，全线 3.6 km' },
      { date: '2029.05.05', entry: '步幅数据库采集：策展人步幅 1.15 m' },
      { date: '2029.06.19', entry: '首公里压印完成，共 870 枚足迹' },
      { date: '2029.07.28', entry: '纪念碑刻字完成：「Here, we begin.」' },
    ],
    pickRadius: 250,
    mapShape: 'array',
    tourDwell: 8,
  },
]

export const ARTWORK_MAP: Record<ArtworkId, Artwork> = Object.fromEntries(
  ARTWORKS.map((a) => [a.id, a]),
) as Record<ArtworkId, Artwork>

export const LAUNCH_MANIFEST: LaunchMission[] = [
  {
    id: 'M1',
    name: '羲和一号',
    rocket: '长征-月舟 H 重型',
    site: '文昌 · LC-3 工位',
    window: '2028.05.14 ± 3 d',
    payloads: '玄武岩方柱 ×11 / 祭坛石烧结窑 / 抛射车组件',
    mass: '42.5 t',
    deltaV: '3.12 km/s',
    status: '已就绪',
  },
  {
    id: 'M2',
    name: '羲和二号',
    rocket: '长征-月舟 H 重型',
    site: '文昌 · LC-3 工位',
    window: '2028.06.02 ± 2 d',
    payloads: '凹面镜 ×75 / 灯塔桁架 30 m / 棱镜悬浮组件',
    mass: '38.8 t',
    deltaV: '3.09 km/s',
    status: '总装测试',
  },
  {
    id: 'M3',
    name: '羲和三号',
    rocket: '长征-月舟 H 重型',
    site: '酒泉 · 921 工位',
    window: '2028.06.27 ± 4 d',
    payloads: '建造巡视器 ×12 / 月面电站 / 通信中继',
    mass: '51.2 t',
    deltaV: '3.15 km/s',
    status: '推进剂加注',
  },
  {
    id: 'M4',
    name: '羲和四号',
    rocket: '长征-月舟 H 重型',
    site: '文昌 · LC-3 工位',
    window: '2028.07.19 ± 3 d',
    payloads: '拾震桩 ×2016 / 菲涅尔透镜架 ×6 / 碑石与刻字机',
    mass: '33.6 t',
    deltaV: '3.08 km/s',
    status: '方案复核',
  },
  {
    id: 'M5',
    name: '羲和五号',
    rocket: '长征-月舟 H 重型',
    site: '西昌 · LC-2 工位',
    window: '2028.08.08 ± 2 d',
    payloads: '参观舱「望舒一号」/ 信标 ×48 / 旗帜与展签系统',
    mass: '29.4 t',
    deltaV: '3.11 km/s',
    status: '待命',
  },
]

export const LOGISTICS: LogisticsRow[] = [
  { item: '建造巡视器', perMission: '羲和三号 ×12', total: '12 台 · 8.4 t' },
  { item: '凹面镜组件', perMission: '羲和二号 ×75', total: '75 面 · 5.4 t' },
  { item: '烧结窑与透镜窑炉', perMission: '羲和一号 ×1', total: '1 座 · 9.8 t' },
  { item: '拾震桩', perMission: '羲和四号 ×2016', total: '2016 根 · 9.6 t' },
  { item: '菲涅尔透镜架', perMission: '羲和四号 ×6', total: '6 台 · 2.2 t' },
  { item: '信标与参观舱', perMission: '羲和五号', total: '48 盏 · 1 舱' },
]

export const ARTWORK_PROGRESS: ArtworkProgress[] = [
  { id: 'earthrise-ring', roverHours: 3120, roverHoursTotal: 3120, regolithM3: 118000, note: '已竣工' },
  { id: 'dark-spiral', roverHours: 4260, roverHoursTotal: 4260, regolithM3: 196000, note: '已竣工' },
  { id: 'heliostat-terraces', roverHours: 2890, roverHoursTotal: 3050, regolithM3: 41200, note: '棱镜联调中' },
  { id: 'he3-grid', roverHours: 1540, roverHoursTotal: 1680, regolithM3: 8600, note: '桩阵贯入 92%' },
  { id: 'dust-meridian', roverHours: 980, roverHoursTotal: 980, regolithM3: 12400, note: '已竣工' },
  { id: 'echo-array', roverHours: 1330, roverHoursTotal: 1490, regolithM3: 15800, note: '小径推进至第 6 段' },
]

/** 策展工程模式下的阶段总进度（用于面板进度条展示） */
export const PHASE_PROGRESS_HINT = [1, 1, 1, 0.82, 0.06] as const
