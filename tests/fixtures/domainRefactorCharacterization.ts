// Captured from the original implementation before refactoring. No automatic update path.
export const domainCharacterization = {
  "sourceRef": "e1622cd",
  "preflight": [
    {
      "id": "default",
      "inputHash": "f14d57e0501da9450fb3f8fd55386559b16259ae9d2f7daf14acf706c53bf956",
      "outputHash": "3b3d48cbe63718855676d1391793aa8deb4258845c2b176cb27a68b59607c5e4",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "READY_FOR_SEARCH",
          "severity": "info",
          "state": "READY_FOR_SEARCH",
          "context": null
        }
      ]
    },
    {
      "id": "all-unresolved-weights",
      "inputHash": "d75f1e671f5fdb12e3d954ecac062e3306aae1e38faa16cbc9c8bfec14d786ad",
      "outputHash": "455b4985f35aa33289f2461422ae8012ceeacdabcac0c8ed235b1559a92acc5c",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "MISSING_CONTENT",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "missing-content"
          }
        },
        {
          "code": "MISSING_ENCOUNTER",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "missing-encounter"
          }
        },
        {
          "code": "MISSING_FACTION",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "missing-faction"
          }
        },
        {
          "code": "MISSING_PIECE",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "missing-piece"
          }
        },
        {
          "code": "READY_FOR_SEARCH",
          "severity": "info",
          "state": "READY_FOR_SEARCH",
          "context": null
        }
      ]
    },
    {
      "id": "required-minimum",
      "inputHash": "d0988dc76455613fbf82b6bbfb359db722b069e1132c295705f6852206faa87e",
      "outputHash": "f473eb533c4173afbbe35b051041f5628939324e908f8a3f02a5c72e4551ea4e",
      "diagnosticOrder": [
        {
          "code": "EFFECTIVE_ROOM_MINIMUM",
          "severity": "info",
          "state": "READY_FOR_SEARCH",
          "context": null
        },
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "READY_FOR_SEARCH",
          "severity": "info",
          "state": "READY_FOR_SEARCH",
          "context": null
        }
      ]
    },
    {
      "id": "required-overflow",
      "inputHash": "767a65112f4ecd2e60cc418c3f664a539076d43f336f86fec071438ed6ffdc38",
      "outputHash": "5753210b58338c76104288905decf625ba4c16f7c14dd1e87a1ecc8285eb32d9",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "INVALID_GRAPH_CONSTRAINT",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "REQUIRED_ROOM_COUNT_OVERFLOW",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        }
      ]
    },
    {
      "id": "missing-required-and-optional",
      "inputHash": "a7715a5a531279378d0061602fc206e97ce8c25d0aeb472bae7d44e89e54ec96",
      "outputHash": "60bdb9268c43509105dc9f4f37b40d9b257765e025d5b186aabe84d07a4a8f86",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "MISSING_ROOM_THEME",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "roomThemeId": "missing-optional"
          }
        },
        {
          "code": "MISSING_ROOM_THEME",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": {
            "roomThemeId": "missing-required"
          }
        }
      ]
    },
    {
      "id": "excluded-required",
      "inputHash": "e2b2841da882d2ae4b7821c27c9a9a81d56e6f829aa0cb5fecc21a7c396e54bc",
      "outputHash": "5180cb7a447ff1e03ef7845ef96ef7bc88a587482cbae1c179f1e22c01bcb14a",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "INVALID_GRAPH_CONSTRAINT",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        },
        {
          "code": "MATERIAL_empty-pieces",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "MISSING_PIECE",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "REQUIRED_ROOM_THEME_EXCLUDED",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": {
            "roomThemeId": "room-theme-chapel"
          }
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        }
      ]
    },
    {
      "id": "no-pieces",
      "inputHash": "30eeeca32ce0545385cedd6ceeaaed132895b4de14fa4c3af423406b14bc04be",
      "outputHash": "15d2f29e47fa530990a055f13079deb1900dceed83830547b7240ba19c60bbd6",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "INVALID_GRAPH_CONSTRAINT",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "MISSING_PIECE",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "REQUIRED_ROOM_THEME_WITHOUT_PIECE",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "roomThemeId": "room-theme-chapel"
          }
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        }
      ]
    },
    {
      "id": "rotation-and-bounds",
      "inputHash": "bc689f4136e27e3da01c3280ec3850ca4d7c4fe4d279e919eb2dd9056eb9da8f",
      "outputHash": "9b74e2e6dfc0630c800e6cd29d3c8d3ad67d4f7c24a53ff3b8be0f62479e6d12",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h4"
          }
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-l-shape"
          }
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-rect-4x4"
          }
        },
        {
          "code": "READY_FOR_SEARCH",
          "severity": "info",
          "state": "READY_FOR_SEARCH",
          "context": null
        },
        {
          "code": "REQUIRED_ROOM_THEME_WITHOUT_PIECE",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "roomThemeId": "room-theme-chapel"
          }
        }
      ]
    },
    {
      "id": "weight-overflow",
      "inputHash": "db32236c539bf38018bc9e0289d376cc06765174f182aa415f72acd0998e2c53",
      "outputHash": "c24bc5d5b7b5a40a4dc2f660e46fcb818aed5e7299e7bbd364bc8ae85b6c2e25",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "TOTAL_WEIGHT_OVERFLOW",
          "severity": "error",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "TOTAL_WEIGHT_OVERFLOW",
          "severity": "error",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "TOTAL_WEIGHT_OVERFLOW",
          "severity": "error",
          "state": "INVALID",
          "context": null
        }
      ]
    },
    {
      "id": "optional-content-zero",
      "inputHash": "b8421927f2398f130c4752a2875527a4d22cf48dca916f79eb5da65de64aa0c2",
      "outputHash": "5742c092f0309ffd505e8c70286fa8e80edbadb5c690018e53495622e6e0149c",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "READY_FOR_SEARCH",
          "severity": "info",
          "state": "READY_FOR_SEARCH",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        }
      ]
    },
    {
      "id": "unresolved-required-content",
      "inputHash": "1cf5e41da07c458c3819182e9d76244f31459085eb3e391b77a248bf2a36ab22",
      "outputHash": "a9644e113bf13877e074cec098053b043624e0d88e38c68ed506e77688e0dacb",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_empty-candidates",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "MATERIAL_empty-candidates",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "MATERIAL_empty-candidates",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "MATERIAL_empty-candidates",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "MATERIAL_empty-candidates",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "MATERIAL_empty-candidates",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "READY_FOR_SEARCH",
          "severity": "info",
          "state": "READY_FOR_SEARCH",
          "context": null
        },
        {
          "code": "REQUIRED_CONTENT_UNAVAILABLE",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "roomThemeId": "room-theme-chapel"
          }
        }
      ]
    },
    {
      "id": "empty-libraries",
      "inputHash": "08e26d3a753d13a6bcce6c4c5a61c972bd2ac8ecb877d64031e8f924eda2519e",
      "outputHash": "5d054f49316e43137149afdd773d8ea1c30a4b5dc6815f80823330502713c80d",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "INSUFFICIENT_ENCOUNTER_CANDIDATES",
          "severity": "warning",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "INVALID_GRAPH_CONSTRAINT",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        },
        {
          "code": "MATERIAL_empty-pieces",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "MISSING_PIECE",
          "severity": "warning",
          "state": "INVALID",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        }
      ]
    },
    {
      "id": "unclaimed-forbidden",
      "inputHash": "57a588323cf4272afc637ad38b856a6bfa877ab0d4a0846a44145e1cd450969f",
      "outputHash": "83cfdd7f83c7ed33a86d41895d725b3259ef05377052ff47e3face46c012db9e",
      "diagnosticOrder": [
        {
          "code": "FACTION_ROOM_THEME_UNAVAILABLE",
          "severity": "warning",
          "state": "NOT_EVALUATED",
          "context": {
            "factionId": "FACTION_PRIVATE_DEFINITION"
          }
        },
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "UNCLAIMED_ROOMS_FORBIDDEN",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        }
      ]
    },
    {
      "id": "factions-no-eligible-room",
      "inputHash": "101159465ac879ab7d16882898876f313b5e8ed46f60b437be2fd829640065e1",
      "outputHash": "360f0f49d27dab6a083b64bad9a902e8c4ef2bf398d3334d0a4ac18de2162e5b",
      "diagnosticOrder": [
        {
          "code": "FACTION_ROOM_THEME_UNAVAILABLE",
          "severity": "warning",
          "state": "NOT_EVALUATED",
          "context": {
            "factionId": "FACTION_PRIVATE_DEFINITION"
          }
        },
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "INSUFFICIENT_FACTION_CANDIDATES",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        }
      ]
    },
    {
      "id": "encounter-empty-weight",
      "inputHash": "2a4a1e93b6eb08a40a9f0ba02dba4aa574049b1fd46662c6fdd1cc7b146cee2a",
      "outputHash": "be7290d02b03177f04e91d83785f2c8af0cbe07f843040886308cf412afb56a5",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "INSUFFICIENT_ENCOUNTER_CANDIDATES",
          "severity": "warning",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "READY_FOR_SEARCH",
          "severity": "info",
          "state": "READY_FOR_SEARCH",
          "context": null
        },
        {
          "code": "ZERO_TOTAL_WEIGHT",
          "severity": "warning",
          "state": "NOT_EVALUATED",
          "context": null
        }
      ]
    },
    {
      "id": "adjacency-conflict",
      "inputHash": "68d8a931e0c03baf55d95738d5aa188d79dfbd08d1c7325e101fb9408da64459",
      "outputHash": "4bb6dfc370729ba0d7fcf7b55fff0e1cb648a7cc0aa899d1dafae62d428788af",
      "diagnosticOrder": [
        {
          "code": "ADJACENCY_TARGET_UNAVAILABLE",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": {
            "ruleId": "required"
          }
        },
        {
          "code": "CONFLICTING_ADJACENCY_RULE",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": {
            "ruleId": "required"
          }
        },
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        }
      ]
    },
    {
      "id": "missing-adjacency",
      "inputHash": "e37b64fd61af958d943ac2b49f233defeda61b8a06ece6a5e1caa5af619498ca",
      "outputHash": "fd46aee9dd0492352507e0bceef24c8893b977f92d2041da5fd7174572c46230",
      "diagnosticOrder": [
        {
          "code": "ADJACENCY_TARGET_UNAVAILABLE",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": {
            "ruleId": "a"
          }
        },
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "MISSING_ROOM_THEME",
          "severity": "error",
          "state": "INVALID",
          "context": {
            "ruleId": "a"
          }
        }
      ]
    },
    {
      "id": "graph-degree-one",
      "inputHash": "535eb250f8d0e0b043db34e1f0750c60325cc2cfbc60a94f6fe7c92693a72efa",
      "outputHash": "96d7ace44c4827f0565211eec10157997fbfb874dfff26328862182ac383a916",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "INVALID_GRAPH_CONSTRAINT",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        }
      ]
    },
    {
      "id": "graph-soft-and-hard-range",
      "inputHash": "b07b97b5a93095dfe798961abd20bea61bfe3d4c6b7369d727d932cc21dba9f2",
      "outputHash": "6976d47267dd0ce1ccf20b992faf2d266f888048f2808e4170a7735b762110ab",
      "diagnosticOrder": [
        {
          "code": "ADDITIONAL_CONNECTION_RANGE_RESTRICTED",
          "severity": "warning",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "GRAPH_RANGE_RESTRICTED",
          "severity": "warning",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "READY_FOR_SEARCH",
          "severity": "info",
          "state": "READY_FOR_SEARCH",
          "context": null
        }
      ]
    },
    {
      "id": "occupied-area",
      "inputHash": "b309d6d04600d7a961e22fde925c96cdb83ebe9bda92b5a460efa9346238733b",
      "outputHash": "e85e7d24b0b0f949cd18d8335cf8bd40a01d577e27e8dd892c29c5c24f0780cc",
      "diagnosticOrder": [
        {
          "code": "GENERATION_FEASIBILITY_NOT_EVALUATED",
          "severity": "info",
          "state": "NOT_EVALUATED",
          "context": null
        },
        {
          "code": "MATERIAL_piece-constraints",
          "severity": "warning",
          "state": "INVALID",
          "context": {
            "definitionId": "piece-corridor-h2"
          }
        },
        {
          "code": "ROOM_AREA_OVERFLOW",
          "severity": "error",
          "state": "PROVEN_IMPOSSIBLE",
          "context": null
        }
      ]
    }
  ],
  "validator": [
    {
      "id": "valid",
      "inputHash": "441dea98200db64ef1b7b297fa07ddcd5a2bf752d2e27b6e9943dcbad08b5f0f",
      "outcome": {
        "kind": "returned",
        "issue": null
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        30,
        30,
        30,
        27,
        27,
        27,
        27,
        27,
        27,
        27,
        27,
        1,
        1,
        1,
        33
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 12,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2803,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "normalized-order",
      "inputHash": "5bbf62310cbfa239f76e345bcbf4f0ca8b20b32d7ba0df192a36ae226417de23",
      "outcome": {
        "kind": "returned",
        "issue": null
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        30,
        30,
        30,
        27,
        27,
        27,
        27,
        27,
        27,
        27,
        27,
        1,
        1,
        1,
        33
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 12,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2803,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "faction-first-error",
      "inputHash": "ae2bb1ab7ccb0864e2cf71646407429ebb892b2b0240a979c26a1e5c7bc3205c",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_FACTION_IDENTITY_MISMATCH",
          "message": "Faction Planの識別情報が一致しません。"
        }
      },
      "ticks": [
        17
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 17,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "attempt-index",
      "inputHash": "a77c22bd6aa022a676737748cf0a317a54baa5e8be0a55dde6ae70f04c6345e6",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "試行番号が不正です。"
        }
      },
      "ticks": [
        16
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 16,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "duplicate-encounter",
      "inputHash": "4522e0c66497d8092fa7494655978ffdaecb01dd89a20f2388e16029e69f80e9",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "Encounter/Entity Keyが重複しています。"
        }
      },
      "ticks": [
        17
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 17,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "duplicate-entity",
      "inputHash": "a683e84a5bb7f425ccc1c73afd8516b9554833e8065c24033acc60848db7c0e9",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "Encounter/Entity Keyが重複しています。"
        }
      },
      "ticks": [
        17
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 17,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "missing-decision",
      "inputHash": "6d07cdfaa3d8ab7eb5e19adf55d7cf4aa2b5cc4fc72203885d9aaee12bb69b4f",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "部屋ごとの抽選記録が不足・重複しています。"
        }
      },
      "ticks": [
        16
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 16,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "missing-optional-decision",
      "inputHash": "f7769db401898f3c07bcc24ccf8ec489ada459fdc0765a5e745bbc2f8dbf88e8",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "部屋ごとの抽選記録が不足・重複しています。"
        }
      },
      "ticks": [
        16
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 16,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "bad-template",
      "inputHash": "dc7a27289266d3df06c80776fbc0b9be31eabbd46ddcd78a974c50d38b097c55",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "Encounterの参照・重み・候補が不正です。"
        }
      },
      "ticks": [
        16,
        1
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 17,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "public-encounter",
      "inputHash": "ae8c2376e931f7ecd7062b5cb665a490b9c2b154a5381b45ca4f2e7a7465a441",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "Encounterの公開情報またはEntity参照が不正です。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 1,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 2,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 790,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "entity-reference",
      "inputHash": "f597c6acee826ffa45e940972fa351b4938291aec6661bf606e67e1a8be0fd7f",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "Entityの参照・種別・Snapshotが不正です。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 6,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2339,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "entity-quantity",
      "inputHash": "a3f7f941195b94fa9d85605f7c7b765755d8ddb4945d3c5ccb671dd67fea59ea",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "数量は1〜1000000の整数で指定してください。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 6,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2339,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "entity-affiliation",
      "inputHash": "d80ec79f94f58db4910cbe2394e911d3ab9981e10110d336a3fe1b4dc4c1ed9c",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENTITY_AFFILIATION_INVALID",
          "message": "Entityの所属が不正です。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 6,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2339,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "required-origin",
      "inputHash": "4c4d174571e9744a7c9f6f5b8a9626b89f2b6df799f29f48051638a525425ced",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENTITY_ORIGIN_INVALID",
          "message": "必須Entryの内容・数量・由来・一意性が不正です。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        2
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 6,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2341,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "encounter-origin",
      "inputHash": "2c60d167b0fb48192f78b4d7437998ff412c5bda05a462804d38397a2029ef8b",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENTITY_ORIGIN_INVALID",
          "message": "Encounter Entityの相互参照・部屋・Entryが不正です。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 6,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2350,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "optional-origin",
      "inputHash": "7343367b8dcc06880de79b27e6affa55fcfa250bdd15e2e57eebe3195e3ef8e1",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "独立Optional Contentの設定・候補・数量・重複・所属が不正です。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 12,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2374,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "unknown-origin",
      "inputHash": "c26054fab8268ca4e9dfed40fc98cbade2445614bb5e86d0d7596d89236b93d4",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENTITY_ORIGIN_INVALID",
          "message": "Entity Originが不正です。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        2
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 6,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2341,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "missing-required",
      "inputHash": "a08e6ded57f4be07caabab91537bd8dcad0028e7ced6e156fd38ee14d77e4a8b",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENTITY_REQUIRED_CONTENT_MISSING",
          "message": "必須Room Contentが欠落しています。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        1
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 12,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2418,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "decision-contradiction",
      "inputHash": "9bbc3c4d18395909a1b7010dc463466dbc72642b22990a0149beb1f0becaf664",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "Encounterの枠・重複・生成由来が不正です。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 1,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 2,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 790,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "optional-decision-contradiction",
      "inputHash": "2bd4cfc0311bbe0527fc8972f00b8635050aec3fee295e79ed148807717e3b7c",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "独立Optional Contentの設定・候補・数量・重複・所属が不正です。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 12,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2374,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "invalid-skip",
      "inputHash": "bcebd1c7f701661d376d5e866cd7f9ae203bff60b7b00e78f0f20fce7ac64055",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "任意Entryのスキップ記録が不正です。"
        }
      },
      "ticks": [
        17,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 12,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2451,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "derived-statistics",
      "inputHash": "b72bfeaf71edafd656264a3714009604118a8acb9e1a95fc4cf68057b3711282",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "識別情報・属性・部屋Summary・統計の独立再計算結果と一致しません。"
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        1,
        1,
        1,
        385,
        385,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        2,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        2,
        1,
        1,
        30,
        30,
        30,
        27,
        27,
        27,
        27,
        27,
        27,
        27,
        27,
        1,
        1,
        1,
        33
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 3,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 12,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2803,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "malformed-null",
      "inputHash": "74234e98afe7498fb5daf1f36ac2d78acc339464f950703b8c019892f982b90b",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "Cannot read properties of null (reading 'encounters')"
        }
      },
      "ticks": [
        2
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "malformed-object",
      "inputHash": "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "Cannot read properties of undefined (reading 'sort')"
        }
      },
      "ticks": [
        2
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 2,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "malformed-array",
      "inputHash": "61e80318d3a47033edcee38f92cf869e5ea57a149ceb5a1b5a2cd21b4b68dd0f",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_ENTITY_PLAN_INVALID",
          "message": "Cannot read properties of null (reading 'sort')"
        }
      },
      "ticks": [
        9
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 9,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "budget-zero",
      "inputHash": "441dea98200db64ef1b7b297fa07ddcd5a2bf752d2e27b6e9943dcbad08b5f0f",
      "outcome": {
        "kind": "thrown",
        "status": "budget-exceeded",
        "issue": {
          "code": "ENCOUNTER_WORK_BUDGET_EXCEEDED",
          "message": "Encounter・Entity生成の処理予算に達しました。",
          "context": {
            "workUnits": 0
          }
        }
      },
      "ticks": [
        16
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 0,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "budget-mid-validation",
      "inputHash": "441dea98200db64ef1b7b297fa07ddcd5a2bf752d2e27b6e9943dcbad08b5f0f",
      "outcome": {
        "kind": "thrown",
        "status": "budget-exceeded",
        "issue": {
          "code": "ENCOUNTER_WORK_BUDGET_EXCEEDED",
          "message": "Encounter・Entity生成の処理予算に達しました。",
          "context": {
            "workUnits": 20
          }
        }
      },
      "ticks": [
        16,
        1,
        1,
        1,
        1,
        385
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 1,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 20,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "cancelled",
      "inputHash": "441dea98200db64ef1b7b297fa07ddcd5a2bf752d2e27b6e9943dcbad08b5f0f",
      "outcome": {
        "kind": "thrown",
        "status": "cancelled",
        "issue": {
          "code": "ENCOUNTER_CANCELLED",
          "message": "Encounter・Entity生成を中断しました。"
        }
      },
      "ticks": [
        16
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 0,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "oversize-input",
      "inputHash": "f616916e3a3f959a714774b32a96be3587c5978fba04dfc9309dc2a82f7323ae",
      "outcome": {
        "kind": "returned",
        "issue": {
          "code": "ENCOUNTER_PLAN_SIZE_LIMIT",
          "message": "Planは12 MiBまでです。"
        }
      },
      "ticks": [
        12304
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 12304,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    },
    {
      "id": "oversize-generated",
      "inputHash": "f616916e3a3f959a714774b32a96be3587c5978fba04dfc9309dc2a82f7323ae",
      "outcome": {
        "kind": "thrown",
        "status": "budget-exceeded",
        "issue": {
          "code": "ENCOUNTER_PLAN_SIZE_LIMIT",
          "message": "Planの12 MiB上限に達しました。"
        }
      },
      "ticks": [
        12304
      ],
      "metrics": {
        "attempts": 0,
        "requiredEntryEvaluations": 0,
        "encounterCandidateEvaluations": 0,
        "applicabilityEvaluations": 0,
        "roleCandidateEvaluations": 0,
        "roleBindingAttempts": 0,
        "contentCandidateEvaluations": 0,
        "quantityResolutions": 0,
        "entityGenerationAttempts": 0,
        "skippedCandidates": 0,
        "backtrackSteps": 0,
        "workUnits": 12304,
        "upstreamValidationUnits": 0,
        "randomWords": 0,
        "suppressedDiagnostics": 0
      }
    }
  ]
} as const;
