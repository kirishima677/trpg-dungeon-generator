# 循環的複雑度

McCabeの指標はControl Flow Graphの独立経路数を表します。Node数N、Edge数E、連結成分数Pに対しM = E - N + 2Pです。一つの関数では通常P=1とし、分岐が増えると必要な経路の観点も増えます。

```ts
function flat(a: boolean, b: boolean) {
  if (a) return 1;
  if (b) return 2;
  return 3;
}
```

この例の基本経路はa=true、a=false/b=true、a=false/b=falseで、CCは3です。ただしCCは全条件組合せ数ではなく、テストが仕様の全てを検査することも保証しません。

自前解析は1+if/loop/case/catch/三項/&&/||/??、nested関数本体は別集計です。ESLint classicはoptional chainingや代入・default等の扱いで異なる場合があります。同じ関数でも定義を揃えず数値差を不具合扱いしません。

今回のESLint詳細設定は上限0として、CCが1以上の全報告を取得します。平均・中央値・p95を計算する場合はProductionとTest/Toolingを分け、匿名関数やcallbackのscopeを明記します。普段の必須gateへCC上限を設けません。

[flat/nested fixture](../../../../tools/quality/fixtures/complexity/src/main.ts)では両方CC3であることを専用ツールで検証します。高CCのValidatorや探索は本質的な条件群を含み、数値だけを下げる分割は目的にしません。
