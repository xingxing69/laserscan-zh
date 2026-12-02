import * as React from 'react';
import { ActivityIndicator, Alert, PermissionsAndroid, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Capabilities, LaserProbe, LaserProfileInfo, SweepResult } from '../modules/laser-core/src';
import { KIND_DETAIL, KIND_LABEL, SOURCE_LABEL, kindTone } from './laser';
import { C, T } from './theme';
import { Button, Row, Segmented } from './ui';

function focusCalLabel(v: string): string {
  if (v === 'calibrated') return '已校准';
  if (v === 'approximate') return '近似';
  if (v === 'uncalibrated') return '未校准';
  return v;
}

export function ProbeScreen(props: { onSaved: (id: string) => void }) {
  const insets = useSafeAreaInsets();
  const [profile, setProfile] = React.useState<LaserProfileInfo>(() => LaserProbe.laserProfile());
  const [caps, setCaps] = React.useState<Capabilities | null>(null);
  const [capsError, setCapsError] = React.useState<string | null>(null);
  const [cameraId, setCameraId] = React.useState<string>('');
  const [grid, setGrid] = React.useState(5);
  const [sweep, setSweep] = React.useState<SweepResult | null>(null);
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null);
  const [showAllVendor, setShowAllVendor] = React.useState(false);

  React.useEffect(() => {
    LaserProbe.capabilities()
      .then((c) => {
        setCaps(c);
        const back = c.cameras.find((x) => x.facing === 'back' && x.afRegionsMax > 0 && !x.physical);
        if (back) setCameraId(back.id);
      })
      .catch((e) => setCapsError(String(e?.message ?? e)));
    const sub = LaserProbe.addListener('onSweepProgress', (p) => setProgress(p));
    return () => {
      sub.remove();
      LaserProbe.cancelSweep();
    };
  }, []);

  const runSweep = async (dark: boolean) => {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
    if (r !== PermissionsAndroid.RESULTS.GRANTED) {
      Alert.alert('相机权限未开启', '请允许相机权限以运行扫描。');
      return;
    }
    setSweep(null);
    const n = dark ? 5 : grid;
    setProgress({ done: 0, total: n * n });
    try {
      setSweep(await LaserProbe.sweep(cameraId, n, dark ? 250 : 350, dark));
    } catch (e: any) {
      if (e?.code !== 'CANCELLED') Alert.alert(dark ? '激光测试失败' : '扫描失败', String(e?.message ?? e));
    } finally {
      setProgress(null);
    }
  };

  const saveSweep = async () => {
    try {
      const r = await LaserProbe.saveLastSweep();
      props.onSaved(r.id);
    } catch (e: any) {
      Alert.alert('无法保存扫描结果', String(e?.message ?? e));
    }
  };

  const useVerdict = () => {
    if (!sweep?.verdict) return;
    setProfile(LaserProbe.setObservedLaser(sweep.verdict.kind));
  };

  const backCams = caps?.cameras.filter((c) => c.facing === 'back') ?? [];
  const sweepable = backCams.filter((c) => c.afRegionsMax > 0 && !c.physical);
  const flaggedSensors = caps?.sensors.filter((s) => s.flagged) ?? [];
  const sweepCam = caps?.cameras.find((c) => c.id === cameraId);
  const manualOk = !!sweepCam?.manualSensor;
  const busy = !!progress;

  return (
    <ScrollView style={s.fill} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 12, paddingBottom: 32 }}>
      <Text style={T.title}>激光硬件</Text>
      <View style={s.card}>
        <Text style={[T.big, { color: kindTone(profile.kind) }]}>{KIND_LABEL[profile.kind]}</Text>
        <Text style={[T.small, { marginTop: 2 }]}>
          {profile.family}，{SOURCE_LABEL[profile.source] ?? profile.source}
        </Text>
        <Text style={[T.body, { marginTop: 10 }]}>{KIND_DETAIL[profile.kind]}</Text>
        {profile.observedKind && profile.observedKind !== profile.tableKind ? (
          <Text style={[T.small, { marginTop: 8, color: C.warn }]}>
            你的测试显示为{KIND_LABEL[profile.observedKind]}；规格表显示为
            {KIND_LABEL[profile.tableKind]}。扫描器以你的测试结果为准。
          </Text>
        ) : (
          <Text style={[T.small, { marginTop: 8 }]}>{profile.note}</Text>
        )}
        {profile.observedKind ? (
          <Button
            label="忘记测试结果"
            onPress={() => setProfile(LaserProbe.setObservedLaser(null))}
            style={{ marginTop: 12 }}
          />
        ) : null}
      </View>

      <Text style={[T.title, { marginTop: 28 }]}>激光测试</Text>
      <Text style={[T.small, { marginTop: 4 }]}>
        将相机曝光降到最短，使相位对焦失效，只有激光仍能合焦；然后依次测试 25 个区域。请将手机对准约 40 厘米外的物体，
        后方留出墙面，使远近景物落在画面不同位置。把手机支稳，测试约需 30 秒。
      </Text>
      {sweepable.length > 1 ? (
        <View style={{ marginTop: 12 }}>
          <Segmented
            options={sweepable.map((c) => ({ value: c.id, label: `相机 ${c.id}` }))}
            value={cameraId}
            onChange={setCameraId}
            disabled={busy}
          />
        </View>
      ) : null}
      <Button
        label={progress ? `测量中 ${progress.done} / ${progress.total}` : '运行激光测试'}
        kind="primary"
        onPress={() => runSweep(true)}
        disabled={!cameraId || busy || !manualOk}
        style={{ marginTop: 12 }}
      />
      {busy ? <Button label="取消" kind="danger" onPress={() => LaserProbe.cancelSweep()} style={{ marginTop: 8 }} /> : null}
      {sweepCam && !manualOk ? (
        <Text style={[T.small, { color: C.warn, marginTop: 8 }]}>
          此相机不支持手动曝光，无法运行激光测试。
        </Text>
      ) : null}

      {sweep?.verdict ? (
        <View style={s.card}>
          <Text style={[T.big, { color: kindTone(sweep.verdict.kind) }]}>{KIND_LABEL[sweep.verdict.kind]}</Text>
          <Text style={[T.body, { marginTop: 6 }]}>{sweep.verdict.reason}</Text>
          <Text style={[T.small, { marginTop: 6 }]}>
            {sweep.verdict.validCells} / {sweep.cells.length} 个区域合焦，{sweep.verdict.distinct} 个不同距离，帧亮度{' '}
            {sweep.meanLuma >= 0 ? Math.round(sweep.meanLuma) : '--'} / 255
            {sweep.verdict.confident ? '' : '尚未得出结论'}。
          </Text>
          {sweep.verdict.kind !== profile.kind || profile.source !== 'observed' ? (
            <Button
              label="将此结果用于扫描"
              kind={sweep.verdict.confident ? 'primary' : 'plain'}
              onPress={useVerdict}
              style={{ marginTop: 12 }}
            />
          ) : (
            <Text style={[T.small, { marginTop: 8, color: C.agree }]}>扫描器正在使用此结果。</Text>
          )}
        </View>
      ) : null}

      <Text style={[T.title, { marginTop: 28 }]}>对焦网格</Text>
      <Text style={[T.small, { marginTop: 4 }]}>
        用正常曝光做同样的扫描：仅凭对焦得到一张粗略深度图，激光与相位对焦共同参与。保存后可作为点云查看。
      </Text>
      <View style={{ marginTop: 12 }}>
        <Segmented
          options={[
            { value: 3, label: '3 x 3' },
            { value: 5, label: '5 x 5' },
            { value: 8, label: '8 x 8' },
          ]}
          value={grid}
          onChange={setGrid}
          disabled={busy}
        />
      </View>
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
        <Button
          label={busy ? '取消' : '运行对焦网格'}
          kind={busy ? 'danger' : 'plain'}
          onPress={busy ? () => LaserProbe.cancelSweep() : () => runSweep(false)}
          disabled={!cameraId}
          style={{ flex: 1 }}
        />
        {sweep ? <Button label="保存为点云" onPress={saveSweep} disabled={busy} style={{ flex: 1 }} /> : null}
      </View>

      {sweep ? <SweepGrid sweep={sweep} /> : null}

      <Text style={[T.title, { marginTop: 28 }]}>此手机提供什么</Text>
      <Text style={[T.small, { marginTop: 4 }]}>
        应用无法读取激光的原始分区数据。它们能读到的只是激光驱动的对焦距离，以及厂商选择公开的相机私有键。
      </Text>

      {capsError ? <Text style={[T.body, { color: C.warn, marginTop: 12 }]}>{capsError}</Text> : null}
      {!caps && !capsError ? <ActivityIndicator color={C.survey} style={{ marginTop: 24 }} /> : null}

      {caps ? (
        <View style={s.card}>
          <Row label="设备" value={`${caps.device.manufacturer} ${caps.device.model}`} />
          <Row label="Android" value={`API ${caps.device.sdk}`} />
          {caps.device.soc ? <Row label="芯片" value={caps.device.soc} /> : null}
          <Row
            label="ARCore"
            value={caps.arcore.replace(/_/g, ' ').toLowerCase()}
            tone={caps.arcore.startsWith('SUPPORTED') ? C.agree : C.warn}
          />
          <Row
            label="传感器列表中的测距传感器"
            value={flaggedSensors.length ? flaggedSensors.map((x) => x.name).join(', ') : '无'}
          />
        </View>
      ) : null}

      {backCams.map((cam) => {
        const vendorFlags = Object.entries(cam.flaggedCharacteristics);
        const flaggedResult = cam.vendorResultKeys.filter((k) =>
          /(tof|laser|ldaf|depth|distance|range|zone|spad|vl53|flight|pdaf|focus)/i.test(k),
        );
        return (
          <View key={cam.id} style={s.card}>
            <Text style={[T.body, { fontWeight: '600', marginBottom: 4 }]}>
              后置相机 {cam.id}
              {cam.physical ? '（逻辑相机的物理镜头）' : ''}
            </Text>
            <Row
              label="对焦距离"
              value={focusCalLabel(cam.focusCalibration)}
              tone={cam.focusCalibration === 'calibrated' ? C.agree : cam.focusCalibration === 'approximate' ? C.survey : C.warn}
            />
            <Row label="最近对焦" value={cam.minFocusM > 0 ? `${(cam.minFocusM * 100).toFixed(1)} 厘米` : '定焦'} />
            <Row label="超焦距" value={cam.hyperfocalM > 0 ? `${cam.hyperfocalM.toFixed(2)} 米` : '不适用'} />
            <Row label="对焦区域" value={String(cam.afRegionsMax)} />
            <Row label="手动曝光" value={cam.manualSensor ? '支持' : '不支持'} />
            <Row label="深度流" value={cam.depthFormats.length ? cam.depthFormats.join(', ') : '无'} />
            <Row label="厂商结果键" value={`共 ${cam.vendorResultKeys.length} 项，${flaggedResult.length} 项与测距相关`} />
            {flaggedResult.slice(0, showAllVendor ? 200 : 6).map((k) => (
              <Text key={k} style={s.key}>{k}</Text>
            ))}
            {vendorFlags.length ? (
              <>
                <Text style={[T.small, { marginTop: 8 }]}>厂商特性中与测距相关的项</Text>
                {vendorFlags.slice(0, showAllVendor ? 200 : 6).map(([k, v]) => (
                  <Text key={k} style={s.key}>{k} = {v}</Text>
                ))}
              </>
            ) : null}
          </View>
        );
      })}
      {backCams.some((c) => c.vendorResultKeys.length > 6) ? (
        <Button
          label={showAllVendor ? '显示更少键' : '显示所有测距相关键'}
          onPress={() => setShowAllVendor((v) => !v)}
          style={{ marginTop: 8 }}
        />
      ) : null}
    </ScrollView>
  );
}

function SweepGrid({ sweep }: { sweep: SweepResult }) {
  const valid = sweep.cells.filter((c) => c.meters > 0);
  const zs = valid.map((c) => c.meters);
  const zMin = Math.min(...zs);
  const zMax = Math.max(...zs);
  const distinct = new Set(valid.map((c) => c.meters.toFixed(2))).size;
  const vendorKeys = new Set(sweep.cells.flatMap((c) => Object.keys(c.vendor)));
  return (
    <View style={{ marginTop: 16 }}>
      <Text style={[T.small, { marginBottom: 6 }]}>{sweep.dark ? '激光测试结果' : '对焦网格结果'}</Text>
      <View style={[s.grid, { aspectRatio: sweep.width / sweep.height }]}>
        {Array.from({ length: sweep.grid }).map((_, row) => (
          <View key={row} style={{ flex: 1, flexDirection: 'row' }}>
            {sweep.cells
              .filter((c) => c.row === row)
              .map((c) => {
                const t = c.meters > 0 && zMax > zMin ? (c.meters - zMin) / (zMax - zMin) : 0.5;
                return (
                  <View
                    key={c.col}
                    style={[
                      s.cell,
                      { backgroundColor: c.meters > 0 ? depthColor(t) : C.ink },
                      !c.focused && { opacity: 0.55 },
                    ]}
                  >
                    <Text style={[T.num, { fontSize: sweep.grid >= 8 ? 10 : 13, color: '#0B1218' }]}>
                      {c.meters > 0 ? (c.meters * 100).toFixed(sweep.grid >= 8 ? 0 : 1) : '--'}
                    </Text>
                  </View>
                );
              })}
          </View>
        ))}
      </View>
      <Text style={[T.small, { marginTop: 8 }]}>
        每格为厘米数，近处偏暖色，褪色 = 未合焦。{valid.length} / {sweep.cells.length} 个已测，
        {distinct} 个不同数值{sweep.lensReset ? '，各区域间镜头归位到无穷远' : ''}。
        {vendorKeys.size ? ` 观察到的厂商键：${Array.from(vendorKeys).join(', ')}。` : ''}
      </Text>
    </View>
  );
}

// near (t=0) warm yellow -> far (t=1) cool blue
function depthColor(t: number): string {
  const a = [242, 194, 48];
  const b = [70, 130, 190];
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: C.ink },
  card: { backgroundColor: C.panel, borderRadius: 14, padding: 14, marginTop: 14 },
  key: { color: C.muted, fontSize: 12, marginTop: 2 },
  grid: { width: '100%', borderRadius: 10, overflow: 'hidden', backgroundColor: C.panel },
  cell: { flex: 1, margin: 1, alignItems: 'center', justifyContent: 'center' },
});
