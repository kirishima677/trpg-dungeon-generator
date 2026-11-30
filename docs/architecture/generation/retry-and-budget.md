# 再試行・Work Budget・Checkpoint

対象: 現行生成基盤。調査基準: `211d221`（2026-11-30）。As-Isと既知の制約を記述します。

`GenerationWorkBudget`はlimit/used/remainingとatomicなconsumeを持ちます。拒否されたconsumeは消費せず、成功した消費は返金しません。local viewは受理した単位を親へ一度だけ課金します。Workは候補評価・探索・検証等の規約上の処理量で、msでも完成率でもありません。

現行policyは`integrated-retry-v1`、最大48 Stage呼出し、Stage開始上限はcomposition 2、graph 2、placement 3、routing 2、faction 2、encounter-entity 2、scenario 2です。Stage内部のattempt上限と、この統合呼出し上限は異なります。

`stageAllocation`は残り予算から最終検証10%と必要な下流用10%を残し、composition/graphは総予算の12%、placementは20%、routingは14%を基準に局所viewを作ります。routingのattempt補正等は実関数を参照します。Assembly予約は5%。予約は消費ではなく、未消費の割当を一括で失うわけではありません。

```mermaid
flowchart TD
  Result["Stage result"] --> Success{"success ?"}
  Success -->|yes| Validate["validate and freeze checkpoint"] --> Next["next Stage"]
  Success -->|no| Terminal{"input / validation / cancelled ?"}
  Terminal -->|yes| End["finish report"]
  Terminal -->|no| Recommend["diagnostic recommendation or nearest available ancestor"]
  Recommend --> Available{"retry and Work remain ?"}
  Available -->|no| End
  Available -->|yes| Invalidate["invalidate target and downstream checkpoints"]
  Invalidate --> Attempt["increment target attempt, reset downstream attempts"] --> Result
```

```mermaid
sequenceDiagram
  participant O as Orchestrator
  participant P as Placement
  participant R as Corridor
  participant C as Checkpoints
  O->>P: attempt 0
  P-->>O: validated Plan
  O->>C: retain successful prefix
  O->>R: route attempt 0
  R-->>O: bounded failure / recommendation
  O->>C: invalidate selected retry target and downstream
  Note over O,C: Composition/Graph may be reused only with matching identities
  O->>P: if retry target is placement, next attempt
  P-->>O: new Plan
  O->>R: routing attempt reset for new upstream
```

Routing失敗が常にPlacement retryを選ぶという意味ではありません。`retryTarget`は診断推奨、失敗種別、利用済みattemptを見ます。`proven-impossible`は現在の入力範囲の証明で、上流入力を変えると成立する可能性があります。`invalid-input`、`cancelled`、`validation-failed`はretry対象にしません。

CheckpointはRecipe Identity、統合版、入力prefixのIdentity、出力Identity、凍結Plan、validated印を持ちます。任意の過去候補を復活させるcacheではありません。`nextAttempt`は対象を増やし下流を0へ戻し、上流の決定だけを再利用します。これらを変えるとSeedが同じでもGoldenが変わるため、純粋なrefactorと区別します。

```mermaid
sequenceDiagram
  participant UI as Main UI
  participant Client as Worker Client
  participant Worker as Busy Worker
  UI->>Client: cancel
  Client->>Worker: terminate()
  Client->>Client: detach listeners / abort restoration
  Note over Worker: A cancel message alone cannot interrupt its synchronous loop
  Client-->>UI: cancelled, keep previous candidate
```

コード: [workBudget](../../../src/model/generation/workBudget.ts)、[retry](../../../src/model/generation/integrated/retry.ts)、[checkpoints](../../../src/model/generation/integrated/checkpoints.ts)、[runtime](../../../src/model/generation/integrated/runtime.ts)。検証: [integratedControl](../../../tests/integratedControl.test.ts)、[integratedRetryRegression](../../../tests/integratedRetryRegression.test.ts)、[generationWorker](../../../tests/generationWorker.test.ts)。

関連: [Architecture索引](../README.md) / [固定Seed基準](../../../reports/audit/generation-baseline.json)。計算量の一般論は実測の成功保証ではありません。
