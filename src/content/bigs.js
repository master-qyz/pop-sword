// 大家伙：每座岛第二次停的时候立在场边，剑比它长、线又压得到，就能连根拔起，得一个这一局都在的本事。
// need 要几米剑（按那一站的剑长折算，见 pick.js）；apply 改 stats；每座岛两件，每局挑一件。
export const BIGS = {
  mill:    { id: 'mill',    land: 's1', name: '风车',     power: '飞剑绕身', say: '两把飞剑绕着你转', icon: 'orbit',   arch: 'mill',    apply: (s) => { s.orbit += 2; } },
};
export const bigsOf = (land) => Object.values(BIGS).filter((b) => b.land === land);
