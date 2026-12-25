// 大家伙：每座岛第二次停的时候立在场边，剑比它长、线又压得到，就能连根拔起，得一个这一局都在的本事。
// 每座岛两件，每局挑一件；本事都是一直在、不用按的，十件各不相同。拔起来以后缩成一串挂在剑柄后头（play/charms.js）。
// power 场上用的四个字；say 图鉴里的一句话；arch 用哪个模型（content/props.js 的地标）；apply 改 stats。要几米剑按那一站折算，见 pick.js 的 placeBig。
export const BIGS = {
  mill:   { id: 'mill',   land: 's1', name: '风车',   power: '飞剑绕身', say: '两把飞剑绕着你转',       icon: 'orbit',   arch: 'p_mill',    apply: (s) => { s.orbit += 2; } },
  camp:   { id: 'camp',   land: 's1', name: '营帐',   power: '砍怪爆金', say: '砍倒的怪都炸出金币',     icon: 'coin',    arch: 'hut',       apply: (s) => { s.gild += 4; } },
  elf:    { id: 'elf',    land: 's2', name: '树屋',   power: '精灵帮手', say: '小精灵跟着你，自己会打', icon: 'star',    arch: 'p_elf',     apply: (s) => { s.elf += 1; } },
  cap:    { id: 'cap',    land: 's2', name: '巨菇',   power: '剑影变长', say: '停住时剑多长两成',       icon: 'grow',    arch: 'p_shroomA', apply: (s) => { s.lineLen *= 1.2; } },
  obel:   { id: 'obel',   land: 's3', name: '方尖碑', power: '背后生剑', say: '剑柄后头也长出一截剑',   icon: 'double',  arch: 'p_obel',    apply: (s) => { s.back += 0.45; } },
  sphinx: { id: 'sphinx', land: 's3', name: '狮身像', power: '多一条命', say: '倒下了能再站起来一次',   icon: 'phoenix', arch: 'p_sphinx',  apply: (s) => { s.revive += 1; } },
  tomb:   { id: 'tomb',   land: 's4', name: '剑冢碑', power: '闪避带斩', say: '闪过去的路上全砍一刀',   icon: 'dash',    arch: 'p_tomb',    apply: (s) => { s.shadow += 1; } },
  ice:    { id: 'ice',    land: 's4', name: '大冰晶', power: '冰罩护身', say: '隔一会儿替你挡一下',     icon: 'shield',  arch: 'p_icew',    apply: (s) => { s.guard += 1; } },
  watch:  { id: 'watch',  land: 's5', name: '哨塔',   power: '多转一圈', say: '转整圈那一刀多转一圈',   icon: 'spin',    arch: 'p_watch',   apply: (s) => { s.twice += 1; } },
  idol:   { id: 'idol',   land: 's5', name: '魔王像', power: '一捅两下', say: '停住捅老大，掉双倍的血', icon: 'sword',   arch: 'p_king',    apply: (s) => { s.stabK *= 2; } },
};
export const bigsOf = (land) => Object.values(BIGS).filter((b) => b.land === land);
