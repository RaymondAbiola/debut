/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/debut.json`.
 */
export type Debut = {
  "address": "2xHEH5W7Gct8cNFKZ9rnfNKSxsRK17r3ZvJe8M1HXFDh",
  "metadata": {
    "name": "debut",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Distribution markets for token launch valuations"
  },
  "instructions": [
    {
      "name": "addLiquidity",
      "discriminator": [
        181,
        157,
        89,
        67,
        143,
        182,
        52,
        72
      ],
      "accounts": [
        {
          "name": "provider",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.id",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "deposit",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "market.depositCount",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "relations": [
            "market"
          ]
        },
        {
          "name": "providerCollateral",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "claimLp",
      "discriminator": [
        4,
        196,
        142,
        10,
        43,
        200,
        164,
        3
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "deposit"
          ]
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.id",
                "account": "market"
              }
            ]
          },
          "relations": [
            "deposit"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "deposit",
          "writable": true
        },
        {
          "name": "collateralMint",
          "relations": [
            "market"
          ]
        },
        {
          "name": "ownerCollateral",
          "writable": true
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": []
    },
    {
      "name": "claimPosition",
      "discriminator": [
        168,
        90,
        89,
        44,
        203,
        246,
        210,
        46
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.id",
                "account": "market"
              }
            ]
          },
          "relations": [
            "position"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "collateralMint",
          "relations": [
            "market"
          ]
        },
        {
          "name": "ownerCollateral",
          "writable": true
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": []
    },
    {
      "name": "createMarket",
      "discriminator": [
        103,
        226,
        97,
        235,
        200,
        188,
        251,
        254
      ],
      "accounts": [
        {
          "name": "creator",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "creator"
              },
              {
                "kind": "arg",
                "path": "args.id"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "deposit",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "const",
                "value": [
                  0,
                  0,
                  0,
                  0,
                  0,
                  0,
                  0,
                  0
                ]
              }
            ]
          }
        },
        {
          "name": "collateralMint"
        },
        {
          "name": "creatorCollateral",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "args",
          "type": {
            "defined": {
              "name": "createMarketArgs"
            }
          }
        }
      ]
    },
    {
      "name": "observe",
      "discriminator": [
        204,
        78,
        178,
        115,
        194,
        147,
        65,
        74
      ],
      "accounts": [
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.id",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "poolState"
        },
        {
          "name": "observationState"
        },
        {
          "name": "token0Vault"
        },
        {
          "name": "token1Vault"
        },
        {
          "name": "baseMint",
          "relations": [
            "market"
          ]
        },
        {
          "name": "solUsd",
          "optional": true
        }
      ],
      "args": []
    },
    {
      "name": "setSource",
      "discriminator": [
        136,
        61,
        231,
        10,
        214,
        70,
        18,
        31
      ],
      "accounts": [
        {
          "name": "creator",
          "signer": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.id",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "poolState"
        },
        {
          "name": "baseMint"
        }
      ],
      "args": []
    },
    {
      "name": "settle",
      "discriminator": [
        175,
        42,
        185,
        87,
        144,
        131,
        102,
        212
      ],
      "accounts": [
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.id",
                "account": "market"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "trade",
      "discriminator": [
        178,
        144,
        26,
        216,
        241,
        187,
        206,
        130
      ],
      "accounts": [
        {
          "name": "trader",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.id",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  115,
                  105,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "market.tradeCount",
                "account": "market"
              }
            ]
          }
        },
        {
          "name": "collateralMint",
          "relations": [
            "market"
          ]
        },
        {
          "name": "traderCollateral",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "args",
          "type": {
            "defined": {
              "name": "tradeArgs"
            }
          }
        }
      ]
    },
    {
      "name": "undoTrade",
      "discriminator": [
        28,
        187,
        85,
        247,
        51,
        203,
        139,
        98
      ],
      "accounts": [
        {
          "name": "trader",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.id",
                "account": "market"
              }
            ]
          },
          "relations": [
            "position"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "collateralMint",
          "relations": [
            "market"
          ]
        },
        {
          "name": "traderCollateral",
          "writable": true
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": []
    },
    {
      "name": "void",
      "discriminator": [
        55,
        130,
        74,
        24,
        235,
        14,
        16,
        3
      ],
      "accounts": [
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market.creator",
                "account": "market"
              },
              {
                "kind": "account",
                "path": "market.id",
                "account": "market"
              }
            ]
          }
        }
      ],
      "args": []
    }
  ],
  "accounts": [
    {
      "name": "lpDeposit",
      "discriminator": [
        228,
        76,
        221,
        138,
        156,
        203,
        67,
        139
      ]
    },
    {
      "name": "market",
      "discriminator": [
        219,
        190,
        213,
        55,
        0,
        227,
        198,
        154
      ]
    },
    {
      "name": "position",
      "discriminator": [
        170,
        188,
        143,
        228,
        122,
        64,
        247,
        208
      ]
    }
  ],
  "events": [
    {
      "name": "checkpointed",
      "discriminator": [
        98,
        75,
        60,
        154,
        157,
        193,
        32,
        209
      ]
    },
    {
      "name": "liquidityAdded",
      "discriminator": [
        154,
        26,
        221,
        108,
        238,
        64,
        217,
        161
      ]
    },
    {
      "name": "lpClaimed",
      "discriminator": [
        10,
        0,
        30,
        33,
        125,
        180,
        171,
        129
      ]
    },
    {
      "name": "marketCreated",
      "discriminator": [
        88,
        184,
        130,
        231,
        226,
        84,
        6,
        58
      ]
    },
    {
      "name": "marketSettled",
      "discriminator": [
        237,
        212,
        22,
        175,
        201,
        117,
        215,
        99
      ]
    },
    {
      "name": "marketVoided",
      "discriminator": [
        217,
        12,
        138,
        39,
        108,
        75,
        89,
        26
      ]
    },
    {
      "name": "observed",
      "discriminator": [
        154,
        65,
        198,
        52,
        238,
        11,
        193,
        59
      ]
    },
    {
      "name": "positionClaimed",
      "discriminator": [
        149,
        250,
        141,
        45,
        210,
        198,
        94,
        148
      ]
    },
    {
      "name": "sourceSet",
      "discriminator": [
        16,
        247,
        150,
        106,
        52,
        137,
        45,
        31
      ]
    },
    {
      "name": "tradeUndone",
      "discriminator": [
        146,
        115,
        169,
        4,
        47,
        206,
        13,
        219
      ]
    },
    {
      "name": "traded",
      "discriminator": [
        225,
        202,
        73,
        175,
        147,
        43,
        160,
        150
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "math",
      "msg": "math overflow or out of domain"
    },
    {
      "code": 6001,
      "name": "badCurve",
      "msg": "curve parameters are out of range"
    },
    {
      "code": 6002,
      "name": "badParams",
      "msg": "market parameters are out of range"
    },
    {
      "code": 6003,
      "name": "badSchedule",
      "msg": "schedule is inconsistent or already past"
    },
    {
      "code": 6004,
      "name": "notOpen",
      "msg": "market is not open"
    },
    {
      "code": 6005,
      "name": "tradingClosed",
      "msg": "trading has closed"
    },
    {
      "code": 6006,
      "name": "noMove",
      "msg": "trade does not move the curve"
    },
    {
      "code": 6007,
      "name": "wrongSide",
      "msg": "claimed minimum is on the wrong side of the current mean"
    },
    {
      "code": 6008,
      "name": "notMinimum",
      "msg": "claimed point does not bracket the minimum"
    },
    {
      "code": 6009,
      "name": "collateralAboveLimit",
      "msg": "collateral is above the caller's limit"
    },
    {
      "code": 6010,
      "name": "zeroAmount",
      "msg": "amount must be positive"
    },
    {
      "code": 6011,
      "name": "cannotUndo",
      "msg": "only the latest untouched trade can be undone"
    },
    {
      "code": 6012,
      "name": "badSource",
      "msg": "price source accounts do not match"
    },
    {
      "code": 6013,
      "name": "badPool",
      "msg": "not a readable Raydium CPMM pool or observation"
    },
    {
      "code": 6014,
      "name": "badOracle",
      "msg": "SOL/USD price is missing, unverified or too uncertain"
    },
    {
      "code": 6015,
      "name": "staleOracle",
      "msg": "SOL/USD price is too old"
    },
    {
      "code": 6016,
      "name": "sourceLocked",
      "msg": "price source can no longer be set"
    },
    {
      "code": 6017,
      "name": "emptyPool",
      "msg": "pool has no reserves"
    },
    {
      "code": 6018,
      "name": "outsideWindow",
      "msg": "outside the observation window"
    },
    {
      "code": 6019,
      "name": "tooSoon",
      "msg": "observations are too close together"
    },
    {
      "code": 6020,
      "name": "tooEarly",
      "msg": "too early"
    },
    {
      "code": 6021,
      "name": "notEnoughSamples",
      "msg": "not enough observations to settle"
    },
    {
      "code": 6022,
      "name": "canSettle",
      "msg": "market has enough observations and must be settled instead"
    },
    {
      "code": 6023,
      "name": "notResolved",
      "msg": "market has not been settled or voided yet"
    },
    {
      "code": 6024,
      "name": "unsupportedCollateral",
      "msg": "collateral must be a classic SPL token mint"
    }
  ],
  "types": [
    {
      "name": "checkpointed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "at",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "createMarketArgs",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "id",
            "type": "u64"
          },
          {
            "name": "label",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "mu",
            "type": "i128"
          },
          {
            "name": "sigma",
            "type": "i128"
          },
          {
            "name": "sigmaFloor",
            "type": "i128"
          },
          {
            "name": "backing",
            "type": "u64"
          },
          {
            "name": "feeBps",
            "type": "u16"
          },
          {
            "name": "tradingEnd",
            "type": "i64"
          },
          {
            "name": "settleTime",
            "type": "i64"
          },
          {
            "name": "window",
            "type": "i64"
          },
          {
            "name": "spacing",
            "type": "i64"
          },
          {
            "name": "grace",
            "type": "i64"
          },
          {
            "name": "minSamples",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "liquidityAdded",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "provider",
            "type": "pubkey"
          },
          {
            "name": "index",
            "type": "u64"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "shares",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "lpClaimed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "index",
            "type": "u64"
          },
          {
            "name": "payout",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "lpDeposit",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "index",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "shares",
            "type": "u64"
          },
          {
            "name": "mu",
            "type": "i128"
          },
          {
            "name": "sigma",
            "type": "i128"
          },
          {
            "name": "k",
            "type": "i128"
          }
        ]
      }
    },
    {
      "name": "market",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "creator",
            "type": "pubkey"
          },
          {
            "name": "id",
            "type": "u64"
          },
          {
            "name": "label",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "vaultBump",
            "type": "u8"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "marketStatus"
              }
            }
          },
          {
            "name": "collateralMint",
            "type": "pubkey"
          },
          {
            "name": "collateralDecimals",
            "type": "u8"
          },
          {
            "name": "mu",
            "type": "i128"
          },
          {
            "name": "sigma",
            "type": "i128"
          },
          {
            "name": "k",
            "type": "i128"
          },
          {
            "name": "sigmaFloor",
            "type": "i128"
          },
          {
            "name": "backing",
            "type": "u64"
          },
          {
            "name": "totalShares",
            "type": "u64"
          },
          {
            "name": "feeBps",
            "type": "u16"
          },
          {
            "name": "feePool",
            "type": "u64"
          },
          {
            "name": "openCollateral",
            "type": "u64"
          },
          {
            "name": "retainedFees",
            "docs": [
              "fees kept from undone trades; nobody can claim them back, so a void pays them to LPs"
            ],
            "type": "u64"
          },
          {
            "name": "tradeCount",
            "type": "u64"
          },
          {
            "name": "depositCount",
            "type": "u64"
          },
          {
            "name": "tradingEnd",
            "type": "i64"
          },
          {
            "name": "settleTime",
            "type": "i64"
          },
          {
            "name": "window",
            "type": "i64"
          },
          {
            "name": "spacing",
            "type": "i64"
          },
          {
            "name": "grace",
            "type": "i64"
          },
          {
            "name": "minSamples",
            "type": "u16"
          },
          {
            "name": "sourceSet",
            "type": "bool"
          },
          {
            "name": "baseMint",
            "type": "pubkey"
          },
          {
            "name": "pool",
            "type": "pubkey"
          },
          {
            "name": "observation",
            "type": "pubkey"
          },
          {
            "name": "baseIsToken0",
            "type": "bool"
          },
          {
            "name": "quote",
            "type": {
              "defined": {
                "name": "quoteKind"
              }
            }
          },
          {
            "name": "quoteDecimals",
            "type": "u8"
          },
          {
            "name": "checkpointTotal",
            "docs": [
              "running price total at the last checkpoint (wrapping, Q32 per second)"
            ],
            "type": "u128"
          },
          {
            "name": "lastObserved",
            "docs": [
              "time of the last checkpoint, 0 before the first"
            ],
            "type": "i64"
          },
          {
            "name": "sampleCount",
            "type": "u16"
          },
          {
            "name": "samples",
            "type": {
              "array": [
                "i128",
                64
              ]
            }
          },
          {
            "name": "outcome",
            "type": "i128"
          }
        ]
      }
    },
    {
      "name": "marketCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "creator",
            "type": "pubkey"
          },
          {
            "name": "label",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "mu",
            "type": "i128"
          },
          {
            "name": "sigma",
            "type": "i128"
          },
          {
            "name": "k",
            "type": "i128"
          },
          {
            "name": "backing",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "marketSettled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "outcome",
            "type": "i128"
          },
          {
            "name": "samples",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "marketStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "open"
          },
          {
            "name": "settled"
          },
          {
            "name": "void"
          }
        ]
      }
    },
    {
      "name": "marketVoided",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "samples",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "observed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "x",
            "type": "i128"
          },
          {
            "name": "count",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "position",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "index",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "fMu",
            "type": "i128"
          },
          {
            "name": "fSigma",
            "type": "i128"
          },
          {
            "name": "gMu",
            "type": "i128"
          },
          {
            "name": "gSigma",
            "type": "i128"
          },
          {
            "name": "k",
            "type": "i128"
          },
          {
            "name": "collateral",
            "type": "u64"
          },
          {
            "name": "fee",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "positionClaimed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "index",
            "type": "u64"
          },
          {
            "name": "payout",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "quoteKind",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "usd"
          },
          {
            "name": "sol"
          }
        ]
      }
    },
    {
      "name": "sourceSet",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "baseMint",
            "type": "pubkey"
          },
          {
            "name": "pool",
            "type": "pubkey"
          },
          {
            "name": "quoteSol",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "tradeArgs",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "mu",
            "type": "i128"
          },
          {
            "name": "sigma",
            "type": "i128"
          },
          {
            "name": "xHat",
            "docs": [
              "client-found minimum of g - f, re-checked on chain"
            ],
            "type": "i128"
          },
          {
            "name": "maxCollateral",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "tradeUndone",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "index",
            "type": "u64"
          },
          {
            "name": "refunded",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "traded",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "trader",
            "type": "pubkey"
          },
          {
            "name": "index",
            "type": "u64"
          },
          {
            "name": "mu",
            "type": "i128"
          },
          {
            "name": "sigma",
            "type": "i128"
          },
          {
            "name": "collateral",
            "type": "u64"
          },
          {
            "name": "fee",
            "type": "u64"
          }
        ]
      }
    }
  ]
};
