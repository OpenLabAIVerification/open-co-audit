import type { Party, Site } from './types.ts'

/**
 * Power, H100 equivalents, owner and buildings: Epoch AI, "AI data centers", CC BY 4.0,
 * https://epoch.ai/data/data-centers-documentation, retrieved 2026-12-22.
 * Positions are the nearest town, entered by hand. Floor plans in the simulator are synthetic.
 */
export const DATASET = {
  name: 'Epoch AI, AI data centers',
  url: 'https://epoch.ai/data/data-centers',
  licence: 'CC BY 4.0',
  retrieved: '2026-12-22',
}

export const PARTIES: Record<Party, { name: string; short: string; home: string; lon: number; lat: number }> = {
  us: { name: 'United States', short: 'US', home: 'Washington', lon: -77.04, lat: 38.9 },
  cn: { name: 'China', short: 'CN', home: 'Beijing', lon: 116.41, lat: 39.9 },
}

export const SITES: Site[] = [
  { id: 'memphis', party: 'us', place: 'Memphis', region: 'Tennessee', lon: -90.07, lat: 35.06, dataset: 'Colossus 2', owner: 'SpaceXAI', ownerConfidence: 'confident', powerMW: 1246, h100e: 1475493, buildings: 3, chips: 'B200, B300' },
  { id: 'abilene', party: 'us', place: 'Abilene', region: 'Texas', lon: -99.73, lat: 32.45, dataset: 'OpenAI Stargate Abilene', owner: 'Oracle', ownerConfidence: 'confident', powerMW: 824, h100e: 1018696, buildings: 8, chips: 'B200, B300' },
  { id: 'new-albany', party: 'us', place: 'New Albany', region: 'Ohio', lon: -82.81, lat: 40.08, dataset: 'Meta Prometheus', owner: 'Meta', ownerConfidence: 'confident', powerMW: 833, h100e: 962035, buildings: 19, chips: 'B200, B300' },
  { id: 'new-carlisle', party: 'us', place: 'New Carlisle', region: 'Indiana', lon: -86.51, lat: 41.7, dataset: 'Anthropic-Amazon New Carlisle', owner: 'Amazon', ownerConfidence: 'confident', powerMW: 1037, h100e: 818428, buildings: 18, chips: 'Trainium2' },
  { id: 'fayetteville', party: 'us', place: 'Fayetteville', region: 'Georgia', lon: -84.46, lat: 33.45, dataset: 'Microsoft Fairwater Atlanta', owner: 'Microsoft', ownerConfidence: 'confident', powerMW: 636, h100e: 768769, buildings: 4, chips: 'B200' },
  { id: 'mount-pleasant', party: 'us', place: 'Mount Pleasant', region: 'Wisconsin', lon: -87.88, lat: 42.7, dataset: 'Microsoft Fairwater Wisconsin', owner: 'Microsoft', ownerConfidence: 'confident', powerMW: 369, h100e: 445680, buildings: 1, chips: 'B200' },
  { id: 'pryor', party: 'us', place: 'Pryor', region: 'Oklahoma', lon: -95.32, lat: 36.31, dataset: 'Google Pryor (North)', owner: 'Google', ownerConfidence: 'confident', powerMW: 368, h100e: 636685, buildings: 2, chips: 'TPU v5p, TPU v5e' },
  { id: 'ulanqab', party: 'cn', place: 'Ulanqab', region: 'Inner Mongolia', lon: 113.13, lat: 40.99, dataset: 'VNET Bayin Ulanqab', owner: 'ByteDance', ownerConfidence: 'speculative', powerMW: 221, h100e: 107630, buildings: 4, chips: 'Ascend 910C' },
  { id: 'horinger', party: 'cn', place: 'Horinger', region: 'Inner Mongolia', lon: 111.82, lat: 40.38, dataset: 'Huawei Horinger', owner: 'Huawei', ownerConfidence: 'confident', powerMW: 216, h100e: 103644, buildings: 4, chips: 'Ascend 910C, 910B' },
  { id: 'hohhot', party: 'cn', place: 'Hohhot', region: 'Inner Mongolia', lon: 111.75, lat: 40.84, dataset: 'China Unicom Hohhot', owner: 'China Unicom', ownerConfidence: 'confident', powerMW: 105, h100e: 70977, buildings: 7, chips: 'Ascend 910B, 910C' },
  { id: 'wuhu', party: 'cn', place: 'Wuhu', region: 'Anhui', lon: 118.43, lat: 31.35, dataset: 'Huawei Wuhu', owner: 'Huawei', ownerConfidence: 'confident', powerMW: 197, h100e: 52831, buildings: 5, chips: 'Ascend 910B, 910C, 950PR, H20' },
  { id: 'zhangbei', party: 'cn', place: 'Zhangbei', region: 'Hebei', lon: 114.7, lat: 41.16, dataset: 'Alibaba Zhangbei', owner: 'Alibaba', ownerConfidence: 'confident', powerMW: 169, h100e: 31885, buildings: 6, chips: 'H20' },
]

export const siteOf = (id: string): Site => {
  const site = SITES.find((s) => s.id === id)
  if (!site) throw new Error(`Unknown facility ${id}`)
  return site
}

export const NAMES: Record<Party, string[]> = {
  us: ['Maya Okafor', 'Daniel Reyes', 'Hannah Lindqvist', 'Theo Marsh', 'Priya Raman', 'Caleb Whitlock', 'Rosa Delgado', 'Owen Tran', 'Leah Abrams', 'Marcus Bell', 'Ingrid Sato', 'Julian Frost', 'Nora Castellanos', 'Eli Novak', 'Simone Adeyemi', 'Grant Holloway', 'Tessa Moreau', 'Victor Hale', 'Amara Singh', 'Joel Kessler', 'Dana Whitehorse', 'Felix Romero', 'Iris Calloway', 'Samuel Oyelaran'],
  cn: ['Lin Yue', 'Chen Haoran', 'Zhao Min', 'Wu Jiahui', 'Sun Weilin', 'Gao Rui', 'Tang Shuyi', 'Deng Kai', 'Xu Lanying', 'Ma Tianyu', 'He Qiaolin', 'Luo Zhen', 'Song Anqi', 'Fan Bolin', 'Qin Mei', 'Jiang Feng', 'Yao Xinyi', 'Shen Dawei', 'Peng Yulan', 'Cao Jun', 'Bai Ruoxi', 'Hou Siyuan', 'Guo Lihua', 'Tan Zhiyuan'],
}
