// 云端备份：游戏发布成 claude.ai 上的页面时，把存档也存进该页面的个人空间，换设备或本地存储失效时能接上。
// 本地打开、未登录或没开放存储时 claude.use 不存在或得到 null，整个模块不起作用，只用本地存档。
const WAIT = 1500; // 攒一会儿再写，避免连续购买时频繁写入

export async function cloudSave(G) {
  const use = globalThis.claude?.use; if (typeof use !== 'function') return;
  const save = G.save;
  try {
    const [db, user] = await Promise.all([use('db'), use('user')]), id = await user?.id(); if (!db || !id) return;
    const ref = db.doc(`data/users/${id}/save`); // 平台保证只有本人读得到
    // 等到服务端给出确切答复再合并；没读到之前绝不写，免得用新档盖掉旧档
    const snap = await new Promise((done, fail) => { const off = ref.onSnapshot((s) => { if (s.metadata.fromCache) return; done(s); queueMicrotask(() => off?.()); }, fail); });
    const remote = snap.exists ? snap.data() : null;

    let busy = false, dirty = false, timer = 0, stopped = false;
    const push = async () => {
      timer = 0; if (stopped) return; if (busy) { dirty = true; return; }
      busy = true; dirty = false;
      try { await ref.set(save.export()); } catch (e) { if (e?.code === 'unavailable') { dirty = true; } else stopped = true; } // 没有写权限等：以后只用本地存档
      busy = false; if (dirty) later(WAIT * 4);
    };
    const later = (ms = WAIT) => { if (!timer) timer = setTimeout(push, ms); };

    const join = () => {
      if (remote && save.merge(remote)) { G.game.refreshStats(); G.sword.setSkin(save.data.sword); G.audio.setVolumes(); G.ui.applyQuality(); }
      save.ok = true; save.onWrite = later; later();
      if (G.ui.cur === 'title') G.ui.show('title', { again: true });
    };
    // 正打着就等回到标题再合并，不在半局里改属性
    if (G.game.state === 'title') join(); else { const off = G.bus.on('state', ({ state }) => { if (state === 'title') { off?.(); G.ui.after(0, join, true); } }); }
  } catch { /* 拿不到就只用本地存档 */ }
}
