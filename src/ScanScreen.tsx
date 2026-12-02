import * as React from 'react';
import { Alert, PermissionsAndroid, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScanError, ScanMode, ScanStatus, ScanView, ScanViewRef } from '../modules/laser-core/src';
import { KIND_LABEL, kindTone } from './laser';
import { C, T, fmtCount, fmtMm } from './theme';
import { Button, Segmented } from './ui';

const LASER_TEXT: Record<string, string> = {
  idle: '等待相机启动',
  ok: '激光距离已锁定',
  focusing: '镜头正在重新对焦',
  unfocused: '目标未合焦',
  stale: '移动幅度过大且未重新对焦，请稍停顿',
  disagrees: '激光与 ARCore 读数不一致，跳过此次读数',
  edge: '激光锥跨越边缘，跳过此次读数',
  unverified: '无深度数据可校验，请稍停待镜头稳定',
  uncalibrated: '相机对焦距离无真实单位，激光测距已关闭',
  infinity: '目标超出对焦范围',
  beyond_hyperfocal: '距离过远，超出激光测距范围',
  too_close: '距离过近，请稍微后退',
  out_of_range: '超出激光测距上限',
  no_metadata: '此手机不提供对焦元数据',
  no_focus_key: '此手机不提供对焦距离',
};

const TRACKING_TEXT: Record<string, string> = {
  INSUFFICIENT_LIGHT: '光线太暗无法跟踪，请增加照明',
  EXCESSIVE_MOTION: '移动太快，请放慢',
  INSUFFICIENT_FEATURES: '请对准有纹理的物体',
  CAMERA_UNAVAILABLE: '相机被占用',
  BAD_STATE: '跟踪丢失，请保持静止',
};

const VOXELS = [
  { value: 0.006, label: '精细 6 毫米' },
  { value: 0.01, label: '物体 1 厘米' },
  { value: 0.02, label: '房间 2 厘米' },
];

function modesFor(noLaser: boolean): { value: ScanMode; label: string }[] {
  return [
    { value: 'fused', label: noLaser ? '对焦 + 深度' : '激光 + 深度' },
    { value: 'laser', label: noLaser ? '仅对焦' : '仅激光' },
    { value: 'depth', label: '仅深度' },
  ];
}

export function ScanScreen(props: { onSaved: (id: string) => void }) {
  const insets = useSafeAreaInsets();
  const ref = React.useRef<ScanViewRef>(null);
  const [granted, setGranted] = React.useState<boolean | null>(null);
  const [status, setStatus] = React.useState<ScanStatus | null>(null);
  const [error, setError] = React.useState<ScanError | null>(null);
  const [scanning, setScanning] = React.useState(false);
  const [mode, setMode] = React.useState<ScanMode>('fused');
  const [voxel, setVoxel] = React.useState(0.01);
  const [applyScale, setApplyScale] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA).then((r) =>
      setGranted(r === PermissionsAndroid.RESULTS.GRANTED),
    );
  }, []);

  const save = async () => {
    if (!ref.current) return;
    setSaving(true);
    setScanning(false);
    try {
      const r = await ref.current.save(null);
      Alert.alert(
        '扫描已保存',
        `${fmtCount(r.vertices)} 个网格顶点，${fmtCount(r.cloudPoints)} 个点云点，${fmtCount(r.laserPoints)} 个激光命中。`,
        [
          { text: '继续扫描' },
          { text: '打开', onPress: () => props.onSaved(r.id) },
        ],
      );
    } catch (e: any) {
      Alert.alert('无法保存扫描', String(e?.message ?? e));
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    ref.current?.reset();
  };

  if (granted === false) {
    return (
      <View style={[s.center, { paddingTop: insets.top }]}>
        <Text style={T.title}>相机权限未开启</Text>
        <Text style={[T.small, { marginTop: 8, textAlign: 'center' }]}>
          扫描需要相机。请在 Android 设置中允许，然后重新打开本页。
        </Text>
      </View>
    );
  }
  if (granted === null) return <View style={s.fill} />;

  const st = status;
  const laserOk = st?.laserState === 'ok';
  const tracking = st?.tracking === 'TRACKING';
  const delta =
    st && st.laserMm > 0 && st.arcoreCenterMm > 0 ? (st.laserMm / st.arcoreCenterMm - 1) * 100 : null;
  const scaleTrusted = !!st && st.scaleCount >= 20 && st.scaleMad < 0.05;
  const hint =
    error?.message ??
    (!st
      ? '正在启动 ARCore'
      : !tracking
        ? (TRACKING_TEXT[st.trackingFailure] ?? '请缓慢移动手机以开始跟踪。')
        : !st.depthSupported && mode !== 'laser'
          ? '此手机不支持 ARCore 深度。仅激光模式仍可用。'
          : st.blockLimit
            ? '内存已达上限。请保存或重置后继续。'
            : null);

  return (
    <View style={s.fill}>
      <ScanView
        ref={ref}
        style={StyleSheet.absoluteFill}
        scanning={scanning}
        mode={mode}
        voxelSize={voxel}
        maxDepth={voxel >= 0.02 ? 4 : 2.2}
        laserProfile="auto"
        applyLaserScale={applyScale}
        pointSize={voxel >= 0.02 ? 9 : 6}
        onStatus={(e) => setStatus(e.nativeEvent)}
        onScanError={(e) => setError(e.nativeEvent)}
      />

      <View style={[s.top, { paddingTop: insets.top + 8 }]} pointerEvents="none">
        <View style={[s.dot, { backgroundColor: tracking ? C.agree : C.warn }]} />
        <Text style={s.topText}>
          {tracking ? '跟踪中' : '未跟踪'}
          {st ? `   ${Math.round(st.fps)} fps` : ''}
          {st && !st.depthSupported ? '   无深度' : ''}
        </Text>
        <View style={{ flex: 1 }} />
        {st ? (
          <Text style={[s.topText, { color: kindTone(st.laserKind) }]}>
            {KIND_LABEL[st.laserKind]}
            {st.laserSource === 'observed' ? '，已测试' : ''}
          </Text>
        ) : null}
      </View>

      <View style={[s.reticle, laserOk && { borderColor: C.laser }]} pointerEvents="none" />
      <View style={s.readout} pointerEvents="none">
        <Text style={[T.hero, { color: laserOk ? C.text : C.muted }]}>
          {fmtMm(st?.laserMm ?? -1)}
          <Text style={[T.big, { color: C.muted }]}> 毫米</Text>
        </Text>
        <Text style={[T.small, { color: laserOk ? C.laser : C.muted }]}>
          {LASER_TEXT[st?.laserState ?? 'idle'] ?? st?.laserState}
        </Text>
        {st && st.arcoreCenterMm > 0 ? (
          <Text style={[T.small, { marginTop: 2 }]}>
            ARCore 深度 {fmtMm(st.arcoreCenterMm)} 毫米
            {delta !== null ? `，激光 ${delta >= 0 ? '+' : ''}${delta.toFixed(1)}%` : ''}
          </Text>
        ) : null}
      </View>

      <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
        {hint ? <Text style={s.hint}>{hint}</Text> : null}

        <View style={s.stats}>
          <Stat label="表面点" value={fmtCount(st?.points ?? 0)} />
          <Stat
            label={st?.laserKind === 'none' ? '对焦命中' : '激光命中'}
            value={fmtCount(st?.laserPoints ?? 0)}
            tone={C.laser}
          />
          <Stat label="深度帧" value={fmtCount(st?.depthFrames ?? 0)} />
          <Stat label="融合毫秒" value={st ? st.integrateMs.toFixed(1) : '--'} />
        </View>

        <Segmented
          options={modesFor(st?.laserKind === 'none')}
          value={mode}
          onChange={setMode}
          disabled={saving}
        />
        <View style={{ height: 8 }} />
        <Segmented
          options={VOXELS}
          value={voxel}
          disabled={saving}
          onChange={(v) => {
            if (v === voxel) return;
            if ((st?.points ?? 0) > 0) {
              Alert.alert('更改分辨率？', '这将清除当前扫描。', [
                { text: '取消', style: 'cancel' },
                { text: '清除并更改', style: 'destructive', onPress: () => setVoxel(v) },
              ]);
            } else setVoxel(v);
          }}
        />

        <View style={s.scaleRow}>
          <View style={{ flex: 1 }}>
            <Text style={T.body}>按激光比例缩放模型</Text>
            <Text style={T.small}>
              {applyScale && st && st.lockedScale !== 1
                ? `已锁定 x${st.lockedScale.toFixed(3)}；保存时应用`
                : st && st.scaleCount > 0
                  ? `激光 / ARCore x${st.scaleMedian.toFixed(3)}，来自 ${st.scaleCount} 个样本` +
                    (scaleTrusted ? '' : '，需 20 个稳定样本才能锁定')
                  : '扫描时比较激光与 ARCore 的距离'}
            </Text>
          </View>
          <Switch
            value={applyScale}
            onValueChange={setApplyScale}
            trackColor={{ true: C.survey, false: C.line }}
            thumbColor={C.text}
          />
        </View>

        <View style={s.actions}>
          <Button label="重置" onPress={reset} disabled={saving} style={{ flex: 1 }} />
          <Pressable
            onPress={() => setScanning((v) => !v)}
            disabled={saving || !tracking}
            accessibilityRole="button"
            accessibilityLabel={scanning ? '暂停扫描' : '开始扫描'}
            style={({ pressed }) => [s.shutter, (!tracking || saving) && { opacity: 0.4 }, pressed && { opacity: 0.8 }]}
          >
            <View style={[s.shutterInner, scanning && s.shutterOn]} />
          </Pressable>
          <Button
            label={saving ? '保存中' : '保存'}
            onPress={save}
            disabled={saving || (st?.points ?? 0) === 0}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </View>
  );
}

function Stat(props: { label: string; value: string; tone?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[T.num, { fontSize: 18, color: props.tone ?? C.text }]}>{props.value}</Text>
      <Text style={[T.small, { fontSize: 12 }]}>{props.label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', padding: 32 },
  top: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  topText: { color: C.text, fontSize: 13, textShadowColor: '#000', textShadowRadius: 4 },
  readout: { position: 'absolute', bottom: '50%', marginBottom: 40, left: 0, right: 0, alignItems: 'center' },
  reticle: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginTop: -22,
    marginLeft: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: 'rgba(230,237,242,0.7)',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(19,32,43,0.94)',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  hint: { color: C.warn, fontSize: 14, marginBottom: 10 },
  stats: { flexDirection: 'row', marginBottom: 12, gap: 8 },
  scaleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 12 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 14 },
  shutter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
    borderColor: C.survey,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: C.survey },
  shutterOn: { width: 26, height: 26, borderRadius: 6 },
});
