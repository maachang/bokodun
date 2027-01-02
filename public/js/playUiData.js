// 通常プレイ画面の、見た目だけのダミーデータ（実データは、ゲームの組み立てが決まってから。js/playUi.js が使う）
// ---- ダミーデータ（実データは、ゲームの組み立てが決まってから） ----
export const MSG_SIZES = { s: ['小', '12px'], m: ['中', '16px'], l: ['大', '20px'] };   // メッセージ文字（会話・店のメニュー・立て札と住民のセリフの帯）の大きさ
export const prefs = { msg: 'm' };   // 設定（今は、画面を開いている間だけ有効。保存の仕組みは、あとで決める）
export const MENU = [['stock', 'ストック'], ['status', 'ステータス'], ['equip', '装備'], ['item', '道具'], ['rumor', '噂帳'], ['setting', '設定'], ['account', 'アカウント'], ['help', 'ヘルプ']];
export const keymap = { stock: 'k', status: 'c', equip: 'g', item: 'i', rumor: 'r', setting: 'o', account: 'u', help: 'h' };   // 既定のショートカット（設定で変えられる）

