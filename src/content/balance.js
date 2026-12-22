// 全局平衡旋钮。单个关卡的强度在 stages/*.js，单个敌人/道具的相对数值在各自定义里。
export const BAL = {
  killGrow: 0.022,      // 斩杀一只的基准生长（米，会按当前剑长递减）
  hitGrow: 0.009,      // 命中未斩杀
  grassGrow: 0.0005,   // 每簇草
  propGrow: 0.42,      // 可斩物 grow 的整体倍率
  propXp: 0.4,         // 可斩物 xp 的整体倍率
  propCoin: 0.16,      // 普通大件的金币倍率
  smallCoin: 0.5,      // 花草瓶罐等小物的金币倍率
  landmarkCoin: 0.55,  // 地标的金币倍率
};
