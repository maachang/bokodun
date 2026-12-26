// 地面の明るさ（高さごとに変える色）を、材質ではなく、頂点の色に持たせる。
//   高さごとに材質を分けると、「地面の種類 × 高さ」の数だけ描画の命令が増える（雪山で 300 回以上）。色を頂点に移すと、画像ごとに 1 つにまとめられる。
//   対象は、markGroundTint で目印を付けた材質だけ（途中で色を変える材質に使わない。まとめたあとは、元の材質の色を変えても反映されない）

// 地面・崖の材質に、目印を付ける（clone した材質にも引き継がれる）
export function markGroundTint(mat) {
    mat.userData.groundTint = true;
    return mat;
}

export const hasGroundTint = (mat) => mat.userData?.groundTint === true;

// 頂点 count 個ぶんの色（材質の色と同じ値）を、out（配列）の後ろに足す
export function pushTint(out, mat, count) {
    const { r, g, b } = mat.color;
    for (let i = 0; i < count; i++) out.push(r, g, b);
}

// まとめたメッシュ用の材質: 色は白にして、明るさは頂点の色から取る
export function bakedGroundMaterial(mat) {
    const m = mat.clone();
    m.color.setRGB(1, 1, 1);
    m.vertexColors = true;
    return m;
}
