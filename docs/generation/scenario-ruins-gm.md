# 地下遺跡：指定物品を取得する：刻印のある祭具 × 3 / room\-0004（崩壊区画）

## 冒険概要

- 既存の5部屋、0勢力、3Encounterを用いる。主要目的：指定物品を取得する：刻印のある祭具 × 3 / room\-0004（崩壊区画）。歴史・事件・依頼人・報酬は追加事実として確定しない。
- 推奨開始部屋：room\-0003（外部入口ではありません）

## 冒険への導入

- 探索の関心を「指定物品を取得する：刻印のある祭具 × 3 / room\-0004（崩壊区画）」へ向ける。依頼人や報酬の存在を確定しない。
- 提案：依頼人・報酬・ダンジョン外からの導入はGMが設定する。新しいNPCや外部接続は生成しない。

## 主要目的

- 指定物品を取得する：刻印のある祭具 × 3 / room\-0004（崩壊区画）
- 刻印のある祭具 × 3 / room\-0004（崩壊区画）を対象とする。実在する配置と所在だけを前提に、指定物品を取得する。具体的な成立条件はGMの判断を要する。
- 達成条件：\{"conditions":\[\{"conditions":\[\{"entityKey":"entity\-0006","kind":"entity\-obtained"\},\{"description":"具体的な達成方法と結果をGMが判定する。","kind":"gm\-adjudication"\}\],"kind":"all"\},\{"conditions":\[\{"clueKey":"clue\-0001","kind":"clue\-acquired"\},\{"clueKey":"clue\-0002","kind":"clue\-acquired"\}\],"kind":"any"\}\],"kind":"all"\}
- 提案：達成方法・取得可能性・情報提示・判定はGMが設定する。戦闘や交渉の成功を保証しない。

## 副次目的

- 既存Encounterの解決を図る：遺跡の守護者 / room\-0001（古代の広間）
- 遺跡の守護者 / room\-0001（古代の広間）を対象とする。実在する配置と所在だけを前提に、既存Encounterの解決を図る。具体的な成立条件はGMの判断を要する。
- 達成条件：\{"conditions":\[\{"encounterKey":"encounter\-0001","kind":"encounter\-resolved"\},\{"description":"具体的な達成方法と結果をGMが判定する。","kind":"gm\-adjudication"\}\],"kind":"all"\}
- 提案：達成方法・取得可能性・情報提示・判定はGMが設定する。戦闘や交渉の成功を保証しない。
- 施設を探索する：room\-0004（崩壊区画）
- room\-0004（崩壊区画）を対象とする。実在する配置と所在だけを前提に、施設を探索する。通常物理ネットワーク上の到達可能性を確認する。
- 達成条件：\{"kind":"room\-visited","roomKey":"room\-0004"\}

## ダンジョンの概要

- 部屋 5 / Encounter 3 / Entity Group 9

## 重要施設

- room\-0001（古代の広間） / objective\-target, important\-encounter, secret\-location
- room\-0003（崩壊区画） / starting\-location, clue\-location, secret\-location
- room\-0004（崩壊区画） / objective\-target, important\-encounter
- room\-0005（古代の広間） / important\-encounter

## 手掛かり

- clue\-0001: 情報提供案：刻印のある祭具 × 3 / room\-0004（崩壊区画）へ関心を向ける情報をGMが提示する。情報源の知識・物理的な手紙・事件の存在は確定しない。
- 情報源：\{"kind":"gm\-briefing"\} / gm\-proposal
- 取得条件：\{"kind":"always"\}
- clue\-0002: 情報提供案：刻印のある祭具 × 3 / room\-0004（崩壊区画）へ関心を向ける情報をGMが提示する。情報源の知識・物理的な手紙・事件の存在は確定しない。
- 情報源：\{"kind":"room","roomKey":"room\-0003"\} / gm\-proposal
- 取得条件：\{"kind":"room\-visited","roomKey":"room\-0003"\}

## 冒険の進行

- 条件式が正規の情報源です。ORの辺を全て必須と解釈しない。
- 必須依存の順序：clue\-0001 → clue\-0002 → event\-0001 → event\-0002 → event\-0003 → hook\-0001 → objective\-0001 → objective\-0002 → objective\-0003 → resolution\-0001 → resolution\-0002 → resolution\-0003 → resolution\-0004
- room\-0004（崩壊区画）を訪問した際に関連目的の状況を確認する。自動的なゲーム状態変更は行わない。
- room\-0001（古代の広間）を訪問した際に関連目的の状況を確認する。自動的なゲーム状態変更は行わない。
- room\-0004（崩壊区画）を訪問した際に関連目的の状況を確認する。自動的なゲーム状態変更は行わない。

## Encounter一覧

- encounter\-0001: 遺跡の守護者 / room\-0001
- 適用条件：\{"allowedControlStatuses":\[\],"dungeonThemeSelection":\{"excludeDungeonThemeIds":\[\],"includeDungeonThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\},"roomThemeSelection":\{"excludeRoomThemeIds":\[\],"includeRoomThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\}\}
- Role：
- 遺跡の守護者 × 2 / 未所属 /  /  /  / \{\}
- 刻印のある祭具 × 2 / 未所属 /  /  /  / \{\}
- 床の仕掛け × 4 / 未所属 /  /  /  / \{\}
- encounter\-0002: 遺跡の守護者 / room\-0004
- 適用条件：\{"allowedControlStatuses":\[\],"dungeonThemeSelection":\{"excludeDungeonThemeIds":\[\],"includeDungeonThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\},"roomThemeSelection":\{"excludeRoomThemeIds":\[\],"includeRoomThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\}\}
- Role：
- 遺跡の守護者 × 2 / 未所属 /  /  /  / \{\}
- 刻印のある祭具 × 3 / 未所属 /  /  /  / \{\}
- 床の仕掛け × 2 / 未所属 /  /  /  / \{\}
- encounter\-0003: 遺跡の守護者 / room\-0005
- 適用条件：\{"allowedControlStatuses":\[\],"dungeonThemeSelection":\{"excludeDungeonThemeIds":\[\],"includeDungeonThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\},"roomThemeSelection":\{"excludeRoomThemeIds":\[\],"includeRoomThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\}\}
- Role：
- 遺跡の守護者 × 2 / 未所属 /  /  /  / \{\}
- 刻印のある祭具 × 3 / 未所属 /  /  /  / \{\}
- 床の仕掛け × 3 / 未所属 /  /  /  / \{\}

## 部屋ごとの解説

- room\-0001（古代の広間） / 実占有 4セル / \{"status":"unclaimed"\} / Encounter 1 / Entity Group 3
- 通常接続：edge:\["room\-0001","room\-0004"\] / 秘密接続：edge:\["room\-0001","room\-0003"\]
- 目的：objective\-0002 / 手掛かり： / Event：event\-0002
- entity\-0001: 遺跡の守護者 × 2 / encounter\-entry / 未所属 /  /  /
- entity\-0004: 刻印のある祭具 × 2 / encounter\-entry / 未所属 /  /  /
- entity\-0005: 床の仕掛け × 4 / encounter\-entry / 未所属 /  /  /
- room\-0002（崩壊区画） / 実占有 4セル / \{"status":"unclaimed"\} / Encounter 0 / Entity Group 0
- 通常接続：edge:\["room\-0002","room\-0003"\], edge:\["room\-0002","room\-0005"\] / 秘密接続：
- 目的： / 手掛かり： / Event：
- room\-0003（崩壊区画） / 実占有 4セル / \{"status":"unclaimed"\} / Encounter 0 / Entity Group 0
- 通常接続：edge:\["room\-0002","room\-0003"\] / 秘密接続：edge:\["room\-0001","room\-0003"\]
- 目的： / 手掛かり：clue\-0002 / Event：
- room\-0004（崩壊区画） / 実占有 4セル / \{"status":"unclaimed"\} / Encounter 1 / Entity Group 3
- 通常接続：edge:\["room\-0001","room\-0004"\], edge:\["room\-0004","room\-0005"\] / 秘密接続：
- 目的：objective\-0001, objective\-0003 / 手掛かり： / Event：event\-0001, event\-0003
- entity\-0002: 遺跡の守護者 × 2 / encounter\-entry / 未所属 /  /  /
- entity\-0006: 刻印のある祭具 × 3 / encounter\-entry / 未所属 /  /  /
- entity\-0007: 床の仕掛け × 2 / encounter\-entry / 未所属 /  /  /
- room\-0005（古代の広間） / 実占有 4セル / \{"status":"unclaimed"\} / Encounter 1 / Entity Group 3
- 通常接続：edge:\["room\-0002","room\-0005"\], edge:\["room\-0004","room\-0005"\] / 秘密接続：
- 目的： / 手掛かり： / Event：
- entity\-0003: 遺跡の守護者 × 2 / encounter\-entry / 未所属 /  /  /
- entity\-0008: 刻印のある祭具 × 3 / encounter\-entry / 未所属 /  /  /
- entity\-0009: 床の仕掛け × 3 / encounter\-entry / 未所属 /  /  /

## 終了条件

- success: 主要目的の達成。副次目的の未達は主要目的の成功を否定しない。 / \{"kind":"objective\-completed","objectiveKey":"objective\-0001"\}
- partial\-success: 主要目的の成功に該当しない場合、部分的な進展をGMが評価する。 / \{"conditions":\[\{"conditions":\[\{"kind":"objective\-completed","objectiveKey":"objective\-0002"\},\{"kind":"objective\-completed","objectiveKey":"objective\-0003"\}\],"kind":"any"\},\{"description":"成功条件未達の場合に部分的な進展としてGMが認める。","kind":"gm\-adjudication"\}\],"kind":"all"\}
- failure: GMが主要目的の達成不能を確認した場合の終了。 / \{"description":"主要目的が達成不能とGMが判断する。","kind":"gm\-adjudication"\}
- abandoned: 参加者が冒険を中止した場合の終了。 / \{"description":"冒険中止をGMが確認する。","kind":"gm\-adjudication"\}

## GM向け補足

- 提案：終了後の関係・支配・人物への影響はGMが提案として決める。上流Planへ反映しない。
- 提案：終了後の関係・支配・人物への影響はGMが提案として決める。上流Planへ反映しない。
- 提案：終了後の関係・支配・人物への影響はGMが提案として決める。上流Planへ反映しない。
- 提案：終了後の関係・支配・人物への影響はGMが提案として決める。上流Planへ反映しない。

## 生成上の注意事項

- 構造的に可能な進行だけを評価しています。戦闘・交渉・技能判定の成功は保証しません。
- 終了条件が重なる場合は成功を優先し、それ以外の部分達成・失敗・中止はGMが選択します。
- \{"conditionScope":"static\-possibility\-not\-session\-success","documentApplication":"not\-evaluated","externalEntrance":"not\-defined","feasibility":"requires\-gm\-adjudication","normalReachableRoomKeys":\["room\-0001","room\-0002","room\-0003","room\-0004","room\-0005"\],"resolutionPolicy":"gm\-selects\-success\-first\-partial\-otherwise\-failure\-or\-abandoned"\}
