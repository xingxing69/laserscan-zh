import * as React from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LaserLibrary, ModelView, ScanEntry } from '../modules/laser-core/src';
import { C, T, fmtBytes, fmtCount } from './theme';
import { Button, Segmented } from './ui';

type Meta = {
  name?: string;
  kind?: 'scan' | 'probe';
  createdAt?: number;
  mode?: string;
  voxelSize?: number;
  vertices?: number;
  triangles?: number;
  cloudPoints?: number;
  laserPoints?: number;
  scaleCount?: number;
  scaleMedian?: number;
  device?: string;
};

function parseMeta(e: ScanEntry): Meta {
  try {
    return JSON.parse(e.meta) as Meta;
  } catch {
    return {};
  }
}

export function LibraryScreen(props: { openId: string | null; onOpened: () => void }) {
  const insets = useSafeAreaInsets();
  const [items, setItems] = React.useState<ScanEntry[] | null>(null);
  const [open, setOpen] = React.useState<ScanEntry | null>(null);

  const refresh = React.useCallback(async () => {
    const list = await LaserLibrary.list();
    setItems(list);
    return list;
  }, []);

  const { openId, onOpened } = props;
  React.useEffect(() => {
    let alive = true;
    LaserLibrary.list().then((list) => {
      if (!alive) return;
      setItems(list);
      if (openId) {
        const hit = list.find((x) => x.id === openId);
        if (hit) setOpen(hit);
        onOpened();
      }
    });
    return () => {
      alive = false;
    };
  }, [openId, onOpened]);

  if (open) return <Viewer entry={open} onClose={() => setOpen(null)} onDeleted={() => { setOpen(null); refresh(); }} />;

  return (
    <View style={[s.fill, { paddingTop: insets.top + 12 }]}>
      <Text style={[T.title, { paddingHorizontal: 16 }]}>扫描记录</Text>
      <FlatList
        data={items ?? []}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        onRefresh={refresh}
        refreshing={items === null}
        ListEmptyComponent={
          items ? (
            <Text style={[T.small, { marginTop: 24 }]}>
              暂无扫描。请在「扫描」页开始，或在「探测」页保存扫描网格。
            </Text>
          ) : undefined
        }
        renderItem={({ item }) => {
          const m = parseMeta(item);
          const when = new Date(m.createdAt ?? item.modifiedAt);
          return (
            <Pressable onPress={() => setOpen(item)} style={({ pressed }) => [s.item, pressed && { opacity: 0.8 }]}>
              <View style={{ flex: 1 }}>
                <Text style={T.body}>{m.kind === 'probe' ? '区域扫描' : modeName(m.mode)}</Text>
                <Text style={T.small}>
                  {when.toLocaleDateString()} {when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  {m.voxelSize ? `，${Math.round(m.voxelSize * 1000)} 毫米体素` : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={T.num}>
                  {m.kind === 'probe' ? `${m.cloudPoints ?? 0} 格` : `${fmtCount(m.triangles ?? 0)} 个三角面`}
                </Text>
                {m.laserPoints ? <Text style={[T.small, { color: C.laser }]}>{fmtCount(m.laserPoints)} 个激光命中</Text> : null}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

function modeName(mode?: string) {
  if (mode === 'laser') return '仅激光扫描';
  if (mode === 'depth') return '仅深度扫描';
  return '激光 + 深度扫描';
}

type Layer = 'mesh.ply' | 'cloud.ply' | 'laser.ply';

function Viewer(props: { entry: ScanEntry; onClose: () => void; onDeleted: () => void }) {
  const insets = useSafeAreaInsets();
  const m = parseMeta(props.entry);
  const has = (n: string) => props.entry.files.some((f) => f.name === n);
  const layers = (
    [
      { value: 'mesh.ply', label: '网格' },
      { value: 'cloud.ply', label: '点云' },
      { value: 'laser.ply', label: '激光命中' },
    ] as { value: Layer; label: string }[]
  ).filter((l) => has(l.value));
  const [layer, setLayer] = React.useState<Layer | null>(layers[0]?.value ?? null);
  const [loadInfo, setLoadInfo] = React.useState<string>('');
  const path = layer ? props.entry.files.find((f) => f.name === layer)?.path ?? '' : '';

  const remove = () =>
    Alert.alert('删除此扫描？', '相关文件将从手机中移除。', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          await LaserLibrary.remove(props.entry.id);
          props.onDeleted();
        },
      },
    ]);

  return (
    <View style={s.fill}>
      {path ? (
        <ModelView
          style={StyleSheet.absoluteFill}
          source={path}
          pointSize={layer === 'laser.ply' ? 9 : 4}
          onModelLoad={(e) => {
            const d = e.nativeEvent;
            setLoadInfo(
              d.ok
                ? d.triangles
                  ? `${fmtCount(d.vertices ?? 0)} 个顶点，${fmtCount(d.triangles)} 个三角面`
                  : `${fmtCount(d.vertices ?? 0)} 个点`
                : (d.error ?? '无法加载文件'),
            );
          }}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={T.small}>此扫描没有可查看的文件。</Text>
        </View>
      )}
      <View style={[s.viewerTop, { paddingTop: insets.top + 8 }]}>
        <Button label="返回" onPress={props.onClose} />
        <View style={{ flex: 1 }}>
          <Text style={T.small} numberOfLines={1}>{loadInfo}</Text>
          <Text style={[T.small, { fontSize: 12 }]}>拖动旋转，双指缩放，双击重置</Text>
        </View>
      </View>
      <View style={[s.viewerSheet, { paddingBottom: insets.bottom + 12 }]}>
        {layers.length > 1 && layer ? <Segmented options={layers} value={layer} onChange={setLayer} /> : null}
        {m.scaleCount ? (
          <Text style={[T.small, { marginTop: 10 }]}>
            本次扫描激光与 ARCore 深度对比：x{(m.scaleMedian ?? 1).toFixed(3)}，基于 {m.scaleCount} 个样本
          </Text>
        ) : null}
        <Text style={[T.small, { marginTop: 10 }]}>分享文件</Text>
        <View style={s.files}>
          {props.entry.files
            .filter((f) => f.name !== 'meta.json')
            .map((f) => (
              <Pressable
                key={f.name}
                onPress={() => LaserLibrary.share(f.path).catch((e) => Alert.alert('无法分享', String(e)))}
                style={({ pressed }) => [s.file, pressed && { opacity: 0.7 }]}
              >
                <Text style={T.body}>{f.name}</Text>
                <Text style={[T.small, { fontSize: 12 }]}>{fmtBytes(f.bytes)}</Text>
              </Pressable>
            ))}
        </View>
        <Button label="删除扫描" kind="danger" onPress={remove} style={{ marginTop: 12 }} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: C.ink },
  item: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.panel, borderRadius: 14, padding: 14, gap: 12 },
  viewerTop: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  viewerSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(19,32,43,0.94)',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 16,
  },
  files: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  file: { backgroundColor: C.raised, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
});
