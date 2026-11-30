export const STAGE_LABELS = {
  composition: "部屋構成",
  graph: "接続構造",
  placement: "配置",
  routing: "通路",
  faction: "勢力圏",
  "encounter-entity": "遭遇・コンテンツ",
  scenario: "シナリオ",
  "integrated-validation": "統合検証",
  "document-assembly": "Document組み立て",
  "document-validation": "Document検証",
} as const;
export const PHASE_LABELS = {
  started: "開始",
  progress: "処理中",
  succeeded: "完了",
  failed: "試行失敗",
  retrying: "別の試行へ戻って探索しています",
  cancelled: "中断",
} as const;
