# CI・品質ゲート・ADR

CIは変更を同じ環境とコマンドで検証する仕組みです。Status Checkは実行結果、Required Checkはその結果をマージ条件へ結び付けるRepository設定です。Workflowを置くだけで後者が有効になるわけではありません。

必須gateは機械的に決められる契約に絞ります。複雑度や候補数には妥当な設計上の理由もあるため、任意分析と人の判断を残します。既存負債のratchetは個別identityを許容し、新しい違反への入れ替えを拒否します。件数だけの比較ではこの性質を守れません。

CIは失敗・取消・skipを常に集約し、Artifactへ根拠を残します。最小権限、SHA pin、未信頼コードの扱い、cacheとsecretの分離も必要です。速さのために検査を無条件成功へ変換してはいけません。

ADRは何を選んだかに加え、制約、代替案、欠点、不変条件、再評価条件を残します。Architectureは現在の構造、ADRは判断の背景です。過去理由が不明ならUnknownとし、Historical/Retrospectiveの記録日を過去のDecision Dateへ偽装しません。

[ADR-0015](../../../adr/0015-ci-required-check.md)は今回の集約check、[ADR-0016](../../../adr/0016-documentation-adr-done.md)は同一PRでの文書更新を具体例にしています。Acceptedの判断変更は新ADRとSupersedesで履歴を保ちます。構造の自動検証と判断内容のレビューは別です。
