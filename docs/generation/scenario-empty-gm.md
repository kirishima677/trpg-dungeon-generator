# ダンジョン：施設を探索する：room\-0001

## 冒険概要

- 既存の1部屋、0勢力、0Encounterを用いる。主要目的：施設を探索する：room\-0001。歴史・事件・依頼人・報酬は追加事実として確定しない。
- 推奨開始部屋：room\-0001（外部入口ではありません）

## 冒険への導入

- 探索の関心を「施設を探索する：room\-0001」へ向ける。依頼人や報酬の存在を確定しない。
- 提案：依頼人・報酬・ダンジョン外からの導入はGMが設定する。新しいNPCや外部接続は生成しない。

## 主要目的

- 施設を探索する：room\-0001
- room\-0001を対象とする。実在する配置と所在だけを前提に、施設を探索する。通常物理ネットワーク上の到達可能性を確認する。
- 達成条件：\{"kind":"room\-visited","roomKey":"room\-0001"\}

## ダンジョンの概要

- 部屋 1 / Encounter 0 / Entity Group 0

## 重要施設

- room\-0001 / objective\-target, starting\-location, clue\-location

## 手掛かり

- clue\-0001: 情報提供案：room\-0001へ関心を向ける情報をGMが提示する。情報源の知識・物理的な手紙・事件の存在は確定しない。
- 情報源：\{"kind":"gm\-briefing"\} / gm\-proposal
- 取得条件：\{"kind":"always"\}
- clue\-0002: 情報提供案：room\-0001へ関心を向ける情報をGMが提示する。情報源の知識・物理的な手紙・事件の存在は確定しない。
- 情報源：\{"kind":"room","roomKey":"room\-0001"\} / gm\-proposal
- 取得条件：\{"kind":"room\-visited","roomKey":"room\-0001"\}

## 冒険の進行

- 条件式が正規の情報源です。ORの辺を全て必須と解釈しない。
- 必須依存の順序：clue\-0001 → clue\-0002 → event\-0001 → hook\-0001 → objective\-0001 → resolution\-0001 → resolution\-0002 → resolution\-0003 → resolution\-0004
- room\-0001を訪問した際に関連目的の状況を確認する。自動的なゲーム状態変更は行わない。

## 部屋ごとの解説

- room\-0001 / 実占有 4セル / \{"status":"unclaimed"\} / Encounter 0 / Entity Group 0
- 通常接続： / 秘密接続：
- 目的：objective\-0001 / 手掛かり：clue\-0002 / Event：event\-0001

## 終了条件

- success: 主要目的の達成。副次目的の未達は主要目的の成功を否定しない。 / \{"kind":"objective\-completed","objectiveKey":"objective\-0001"\}
- partial\-success: 主要目的の成功に該当しない場合、部分的な進展をGMが評価する。 / \{"description":"成功条件未達の場合に部分的な進展をGMが認める。","kind":"gm\-adjudication"\}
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
- \{"conditionScope":"static\-possibility\-not\-session\-success","documentApplication":"not\-evaluated","externalEntrance":"not\-defined","feasibility":"structurally\-feasible","normalReachableRoomKeys":\["room\-0001"\],"resolutionPolicy":"gm\-selects\-success\-first\-partial\-otherwise\-failure\-or\-abandoned"\}
