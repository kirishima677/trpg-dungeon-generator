# 廃城：指定物品を取得する：装飾された銀器 × 4 / room\-0003（礼拝堂）

## 冒険概要

- 既存の8部屋、3勢力、7Encounterを用いる。主要目的：指定物品を取得する：装飾された銀器 × 4 / room\-0003（礼拝堂）。歴史・事件・依頼人・報酬は追加事実として確定しない。
- 推奨開始部屋：room\-0001（外部入口ではありません）

## 冒険への導入

- 探索の関心を「指定物品を取得する：装飾された銀器 × 4 / room\-0003（礼拝堂）」へ向ける。依頼人や報酬の存在を確定しない。
- 提案：依頼人・報酬・ダンジョン外からの導入はGMが設定する。新しいNPCや外部接続は生成しない。

## 主要目的

- 指定物品を取得する：装飾された銀器 × 4 / room\-0003（礼拝堂）
- 装飾された銀器 × 4 / room\-0003（礼拝堂）を対象とする。実在する配置と所在だけを前提に、指定物品を取得する。具体的な成立条件はGMの判断を要する。
- 達成条件：\{"conditions":\[\{"conditions":\[\{"entityKey":"entity\-0022","kind":"entity\-obtained"\},\{"description":"具体的な達成方法と結果をGMが判定する。","kind":"gm\-adjudication"\}\],"kind":"all"\},\{"conditions":\[\{"clueKey":"clue\-0001","kind":"clue\-acquired"\},\{"clueKey":"clue\-0002","kind":"clue\-acquired"\}\],"kind":"any"\}\],"kind":"all"\}
- 提案：達成方法・取得可能性・情報提示・判定はGMが設定する。戦闘や交渉の成功を保証しない。

## 副次目的

- 指定物品を取得する：装飾された銀器 × 4 / room\-0005（見張り部屋）
- 装飾された銀器 × 4 / room\-0005（見張り部屋）を対象とする。実在する配置と所在だけを前提に、指定物品を取得する。具体的な成立条件はGMの判断を要する。
- 達成条件：\{"conditions":\[\{"entityKey":"entity\-0017","kind":"entity\-obtained"\},\{"description":"具体的な達成方法と結果をGMが判定する。","kind":"gm\-adjudication"\}\],"kind":"all"\}
- 提案：達成方法・取得可能性・情報提示・判定はGMが設定する。戦闘や交渉の成功を保証しない。
- 既存NPCのGroupと接触する：城内の訪問者 × 2 / room\-0001（兵舎）
- 城内の訪問者 × 2 / room\-0001（兵舎）を対象とする。実在する配置と所在だけを前提に、既存NPCのGroupと接触する。数量付きGroupを一名の固有人物へ分割しない。通常物理ネットワーク上の到達可能性を確認する。
- 達成条件：\{"entityKey":"entity\-0003","kind":"entity\-contacted"\}

## ダンジョンの概要

- 部屋 8 / Encounter 7 / Entity Group 22

## 登場する勢力

- 残存騎士団
- 既存の目的：城内に残る資料の保全。
- 本拠地候補：room\-0003
- 支配：room\-0003, room\-0004, room\-0007
- 係争：room\-0002
- 盗賊団
- 既存の目的：城内での活動拠点の確保。
- 本拠地候補：room\-0008
- 支配：room\-0005, room\-0006, room\-0008
- 係争：
- 邪教団
- 既存の目的：礼拝堂への立ち入り。
- 本拠地候補：room\-0001
- 支配：room\-0001
- 係争：room\-0002

## 重要人物

- 城内の訪問者 × 2 / room\-0001 / faction\-0002。Group参照を維持し、個人の名前・忠誠・捕虜状態を追加しない。
- 城内の訪問者 × 4 / room\-0005 / faction\-0003。Group参照を維持し、個人の名前・忠誠・捕虜状態を追加しない。
- 城内の訪問者 × 4 / room\-0008 / faction\-0001。Group参照を維持し、個人の名前・忠誠・捕虜状態を追加しない。
- 城内の訪問者 × 3 / room\-0007 / faction\-0003。Group参照を維持し、個人の名前・忠誠・捕虜状態を追加しない。
- 城内の訪問者 × 3 / room\-0004 / faction\-0003。Group参照を維持し、個人の名前・忠誠・捕虜状態を追加しない。
- 城内の訪問者 × 4 / room\-0006 / faction\-0001。Group参照を維持し、個人の名前・忠誠・捕虜状態を追加しない。
- 城内の訪問者 × 4 / room\-0003 / faction\-0002。Group参照を維持し、個人の名前・忠誠・捕虜状態を追加しない。

## 重要施設

- room\-0001（兵舎） / objective\-target, starting\-location, faction\-headquarters, clue\-location, important\-encounter, secret\-location
- room\-0002（中央広間） / contested\-location
- room\-0003（礼拝堂） / objective\-target, faction\-headquarters, important\-encounter
- room\-0004（入口） / important\-encounter, secret\-location
- room\-0005（見張り部屋） / objective\-target, important\-encounter
- room\-0006（地下牢） / important\-encounter, secret\-location
- room\-0007（倉庫） / important\-encounter
- room\-0008（宝物庫） / faction\-headquarters, important\-encounter, secret\-location

## 手掛かり

- clue\-0001: 情報提供案：装飾された銀器 × 4 / room\-0003（礼拝堂）へ関心を向ける情報をGMが提示する。情報源の知識・物理的な手紙・事件の存在は確定しない。
- 情報源：\{"kind":"gm\-briefing"\} / gm\-proposal
- 取得条件：\{"kind":"always"\}
- clue\-0002: 情報提供案：装飾された銀器 × 4 / room\-0003（礼拝堂）へ関心を向ける情報をGMが提示する。情報源の知識・物理的な手紙・事件の存在は確定しない。
- 情報源：\{"kind":"room","roomKey":"room\-0001"\} / gm\-proposal
- 取得条件：\{"kind":"room\-visited","roomKey":"room\-0001"\}

## 冒険の進行

- 条件式が正規の情報源です。ORの辺を全て必須と解釈しない。
- 必須依存の順序：clue\-0001 → clue\-0002 → event\-0001 → event\-0002 → event\-0003 → hook\-0001 → objective\-0001 → objective\-0002 → objective\-0003 → resolution\-0001 → resolution\-0002 → resolution\-0003 → resolution\-0004
- room\-0003（礼拝堂）を訪問した際に関連目的の状況を確認する。自動的なゲーム状態変更は行わない。
- room\-0005（見張り部屋）を訪問した際に関連目的の状況を確認する。自動的なゲーム状態変更は行わない。
- room\-0001（兵舎）を訪問した際に関連目的の状況を確認する。自動的なゲーム状態変更は行わない。

## Encounter一覧

- encounter\-0001: 巡回と訪問者 / room\-0001
- 巡回者と訪問者が同じ部屋にいる。対立や協力の成立は未確定。
- 適用条件：\{"allowedControlStatuses":\[\],"dungeonThemeSelection":\{"excludeDungeonThemeIds":\[\],"includeDungeonThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\},"roomThemeSelection":\{"excludeRoomThemeIds":\[\],"includeRoomThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\}\}
- Role：controller → 邪教団 \(faction\-0003\), visitor → 盗賊団 \(faction\-0002\)
- 武装した巡回者 × 2 / faction\-0003 /  /  /  / \{\}
- 城内の訪問者 × 2 / faction\-0002 /  /  /  / \{\}
- 装飾された銀器 × 2 / 未所属 /  /  /  / \{\}
- encounter\-0002: 巡回と訪問者 / room\-0005
- 巡回者と訪問者が同じ部屋にいる。対立や協力の成立は未確定。
- 適用条件：\{"allowedControlStatuses":\[\],"dungeonThemeSelection":\{"excludeDungeonThemeIds":\[\],"includeDungeonThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\},"roomThemeSelection":\{"excludeRoomThemeIds":\[\],"includeRoomThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\}\}
- Role：controller → 盗賊団 \(faction\-0002\), visitor → 邪教団 \(faction\-0003\)
- 武装した巡回者 × 2 / faction\-0002 /  /  /  / \{\}
- 城内の訪問者 × 4 / faction\-0003 /  /  /  / \{\}
- 装飾された銀器 × 4 / 未所属 /  /  /  / \{\}
- encounter\-0003: 巡回と訪問者 / room\-0008
- 巡回者と訪問者が同じ部屋にいる。対立や協力の成立は未確定。
- 適用条件：\{"allowedControlStatuses":\[\],"dungeonThemeSelection":\{"excludeDungeonThemeIds":\[\],"includeDungeonThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\},"roomThemeSelection":\{"excludeRoomThemeIds":\[\],"includeRoomThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\}\}
- Role：controller → 盗賊団 \(faction\-0002\), visitor → 残存騎士団 \(faction\-0001\)
- 武装した巡回者 × 4 / faction\-0002 /  /  /  / \{\}
- 城内の訪問者 × 4 / faction\-0001 /  /  /  / \{\}
- 装飾された銀器 × 3 / 未所属 /  /  /  / \{\}
- encounter\-0004: 巡回と訪問者 / room\-0007
- 巡回者と訪問者が同じ部屋にいる。対立や協力の成立は未確定。
- 適用条件：\{"allowedControlStatuses":\[\],"dungeonThemeSelection":\{"excludeDungeonThemeIds":\[\],"includeDungeonThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\},"roomThemeSelection":\{"excludeRoomThemeIds":\[\],"includeRoomThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\}\}
- Role：controller → 残存騎士団 \(faction\-0001\), visitor → 邪教団 \(faction\-0003\)
- 武装した巡回者 × 2 / faction\-0001 /  /  /  / \{\}
- 城内の訪問者 × 3 / faction\-0003 /  /  /  / \{\}
- 装飾された銀器 × 2 / 未所属 /  /  /  / \{\}
- encounter\-0005: 巡回と訪問者 / room\-0004
- 巡回者と訪問者が同じ部屋にいる。対立や協力の成立は未確定。
- 適用条件：\{"allowedControlStatuses":\[\],"dungeonThemeSelection":\{"excludeDungeonThemeIds":\[\],"includeDungeonThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\},"roomThemeSelection":\{"excludeRoomThemeIds":\[\],"includeRoomThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\}\}
- Role：controller → 残存騎士団 \(faction\-0001\), visitor → 邪教団 \(faction\-0003\)
- 武装した巡回者 × 3 / faction\-0001 /  /  /  / \{\}
- 城内の訪問者 × 3 / faction\-0003 /  /  /  / \{\}
- 装飾された銀器 × 2 / 未所属 /  /  /  / \{\}
- encounter\-0006: 巡回と訪問者 / room\-0006
- 巡回者と訪問者が同じ部屋にいる。対立や協力の成立は未確定。
- 適用条件：\{"allowedControlStatuses":\[\],"dungeonThemeSelection":\{"excludeDungeonThemeIds":\[\],"includeDungeonThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\},"roomThemeSelection":\{"excludeRoomThemeIds":\[\],"includeRoomThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\}\}
- Role：controller → 盗賊団 \(faction\-0002\), visitor → 残存騎士団 \(faction\-0001\)
- 武装した巡回者 × 4 / faction\-0002 /  /  /  / \{\}
- 城内の訪問者 × 4 / faction\-0001 /  /  /  / \{\}
- 装飾された銀器 × 4 / 未所属 /  /  /  / \{\}
- encounter\-0007: 巡回と訪問者 / room\-0003
- 巡回者と訪問者が同じ部屋にいる。対立や協力の成立は未確定。
- 適用条件：\{"allowedControlStatuses":\[\],"dungeonThemeSelection":\{"excludeDungeonThemeIds":\[\],"includeDungeonThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\},"roomThemeSelection":\{"excludeRoomThemeIds":\[\],"includeRoomThemeIds":\[\],"mode":"all","tags":\{"allOf":\[\],"anyOf":\[\],"noneOf":\[\]\}\}\}
- Role：controller → 残存騎士団 \(faction\-0001\), visitor → 盗賊団 \(faction\-0002\)
- 武装した巡回者 × 2 / faction\-0001 /  /  /  / \{\}
- 城内の訪問者 × 4 / faction\-0002 /  /  /  / \{\}
- 装飾された銀器 × 4 / 未所属 /  /  /  / \{\}

## 部屋ごとの解説

- room\-0001（兵舎） / 実占有 4セル / \{"factionKey":"faction\-0003","status":"controlled"\} / Encounter 1 / Entity Group 3
- 通常接続：edge:\["room\-0001","room\-0002"\] / 秘密接続：edge:\["room\-0001","room\-0008"\]
- 目的：objective\-0003 / 手掛かり：clue\-0002 / Event：event\-0003
- entity\-0002: 武装した巡回者 × 2 / encounter\-entry / faction\-0003 /  /  /
- entity\-0003: 城内の訪問者 × 2 / encounter\-entry / faction\-0002 /  /  /
- entity\-0016: 装飾された銀器 × 2 / encounter\-entry / 未所属 /  /  /
- room\-0002（中央広間） / 実占有 4セル / \{"factionKeys":\["faction\-0001","faction\-0003"\],"status":"contested"\} / Encounter 0 / Entity Group 0
- 通常接続：edge:\["room\-0001","room\-0002"\], edge:\["room\-0002","room\-0003"\] / 秘密接続：
- 目的： / 手掛かり： / Event：
- room\-0003（礼拝堂） / 実占有 4セル / \{"factionKey":"faction\-0001","status":"controlled"\} / Encounter 1 / Entity Group 3
- 通常接続：edge:\["room\-0002","room\-0003"\], edge:\["room\-0003","room\-0004"\], edge:\["room\-0003","room\-0007"\] / 秘密接続：
- 目的：objective\-0001 / 手掛かり： / Event：event\-0001
- entity\-0014: 武装した巡回者 × 2 / encounter\-entry / faction\-0001 /  /  /
- entity\-0015: 城内の訪問者 × 4 / encounter\-entry / faction\-0002 /  /  /
- entity\-0022: 装飾された銀器 × 4 / encounter\-entry / 未所属 /  /  /
- room\-0004（入口） / 実占有 4セル / \{"factionKey":"faction\-0001","status":"controlled"\} / Encounter 1 / Entity Group 3
- 通常接続：edge:\["room\-0003","room\-0004"\], edge:\["room\-0004","room\-0005"\] / 秘密接続：edge:\["room\-0004","room\-0006"\]
- 目的： / 手掛かり： / Event：
- entity\-0010: 武装した巡回者 × 3 / encounter\-entry / faction\-0001 /  /  /
- entity\-0011: 城内の訪問者 × 3 / encounter\-entry / faction\-0003 /  /  /
- entity\-0020: 装飾された銀器 × 2 / encounter\-entry / 未所属 /  /  /
- room\-0005（見張り部屋） / 実占有 4セル / \{"factionKey":"faction\-0002","status":"controlled"\} / Encounter 1 / Entity Group 3
- 通常接続：edge:\["room\-0004","room\-0005"\], edge:\["room\-0005","room\-0006"\], edge:\["room\-0005","room\-0008"\] / 秘密接続：
- 目的：objective\-0002 / 手掛かり： / Event：event\-0002
- entity\-0004: 武装した巡回者 × 2 / encounter\-entry / faction\-0002 /  /  /
- entity\-0005: 城内の訪問者 × 4 / encounter\-entry / faction\-0003 /  /  /
- entity\-0017: 装飾された銀器 × 4 / encounter\-entry / 未所属 /  /  /
- room\-0006（地下牢） / 実占有 4セル / \{"factionKey":"faction\-0002","status":"controlled"\} / Encounter 1 / Entity Group 3
- 通常接続：edge:\["room\-0005","room\-0006"\] / 秘密接続：edge:\["room\-0004","room\-0006"\]
- 目的： / 手掛かり： / Event：
- entity\-0012: 武装した巡回者 × 4 / encounter\-entry / faction\-0002 /  /  /
- entity\-0013: 城内の訪問者 × 4 / encounter\-entry / faction\-0001 /  /  /
- entity\-0021: 装飾された銀器 × 4 / encounter\-entry / 未所属 /  /  /
- room\-0007（倉庫） / 実占有 4セル / \{"factionKey":"faction\-0001","status":"controlled"\} / Encounter 1 / Entity Group 3
- 通常接続：edge:\["room\-0003","room\-0007"\] / 秘密接続：
- 目的： / 手掛かり： / Event：
- entity\-0008: 武装した巡回者 × 2 / encounter\-entry / faction\-0001 /  /  /
- entity\-0009: 城内の訪問者 × 3 / encounter\-entry / faction\-0003 /  /  /
- entity\-0019: 装飾された銀器 × 2 / encounter\-entry / 未所属 /  /  /
- room\-0008（宝物庫） / 実占有 4セル / \{"factionKey":"faction\-0002","status":"controlled"\} / Encounter 1 / Entity Group 4
- 通常接続：edge:\["room\-0005","room\-0008"\] / 秘密接続：edge:\["room\-0001","room\-0008"\]
- 目的： / 手掛かり： / Event：
- entity\-0001: 祭壇 × 10 / room\-theme\-required / 未所属 /  /  /
- entity\-0006: 武装した巡回者 × 4 / encounter\-entry / faction\-0002 /  /  /
- entity\-0007: 城内の訪問者 × 4 / encounter\-entry / faction\-0001 /  /  /
- entity\-0018: 装飾された銀器 × 3 / encounter\-entry / 未所属 /  /  /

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
- \{"conditionScope":"static\-possibility\-not\-session\-success","documentApplication":"not\-evaluated","externalEntrance":"not\-defined","feasibility":"requires\-gm\-adjudication","normalReachableRoomKeys":\["room\-0001","room\-0002","room\-0003","room\-0004","room\-0005","room\-0006","room\-0007","room\-0008"\],"resolutionPolicy":"gm\-selects\-success\-first\-partial\-otherwise\-failure\-or\-abandoned"\}
