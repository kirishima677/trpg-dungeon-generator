# コードクローン

Type 1は空白・コメント差、Type 2は識別子等の置換、Type 3は一部追加・削除、Type 4は異なる記述での同じ意味を表す分類です。文字列、token、AST、意味の各手法は同じ能力ではありません。

自前監査は識別子・literalを保持したcross-file 50-token完全一致窓を使い、重なる窓はtoken被覆のunionで数えます。短い同型コード、intra-file、名前変更・意味的同等は分母外です。

jscpd 5ではmin tokens=50、min lines=5、weak mode、TS/TSX/JS/CSSを明示し、Production/Testを分けます。今回の標準分析はsemantic embedding/API送信を利用しません。新しい版で追加された近似機能を既定で有効だと推測しません。

fixtureは同一・空白差・コメント差・識別子差・閾値未満を含み、実際のpairと統計を保存します。jscpdのduplicated line/tokenと自前unionの率は分母が異なるため、単純な大小で優劣を決めません。

共通化候補、意味が違う実装、独立Validator、Reference Model、GM/Player独立Projection、UI構造、宣言データ、Fixture、Generated、誤検出をレビューで分類します。独立性を壊す共通化は、重複率を下げても検証能力を落とし得ます。
