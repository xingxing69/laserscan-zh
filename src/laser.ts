import type { LaserKind } from '../modules/laser-core/src';
import { C } from './theme';

export const KIND_LABEL: Record<LaserKind, string> = {
  multi: '多区激光',
  single: '单区激光',
  laser: '有激光（分区数未知）',
  none: '无激光，仅对焦距离',
  unknown: '未识别激光',
};

export const KIND_DETAIL: Record<LaserKind, string> = {
  multi:
    '每个自动对焦区域对应独立激光分区，读数局部可信，有效距离至 3.5 米。',
  single:
    '单个宽激光锥（约 25 度）。靠近深度边缘的读数会与 ARCore 比对，混合表面则被丢弃。有效距离 2.5 米。',
  laser:
    '具备激光对焦，但分区数量未公开。在激光测试确认前按单区处理。',
  none:
    '对焦距离仅来自相位对焦（PDAF）。作为弱参考，有效距离至 1.2 米。',
  unknown:
    '不在机型对照表中。按保守策略处理，请运行激光测试以识别。',
};

export const SOURCE_LABEL: Record<string, string> = {
  observed: '来自你的激光测试',
  'model table': '来自 Google 公开规格',
  unknown: '尚未识别',
  manual: '手动设定',
};

export function kindTone(kind: LaserKind): string {
  if (kind === 'multi' || kind === 'single' || kind === 'laser') return C.laser;
  if (kind === 'none') return C.muted;
  return C.warn;
}
