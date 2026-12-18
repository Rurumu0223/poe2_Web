# poe2_Web 工程导航

[开发手册](docs/README.md) 汇总各业务模块、[产品约定](docs/product-decisions.md)、[本机接口](docs/interfaces.md)和[回归与交接](docs/maintenance.md)。

工程以[对应关系和快照](docs/architecture.md)组织数据。角色侧、武器组与来源决定本次计算的上下文，词条台账用 `rowKey` 对齐数值，交易映射单独核对官方 ID。运行时配装、规范分析快照和历史副本分别有自己的生命周期。

[字段契约](docs/data-rules.md)和 `node docs/examples/trace-resistance.mjs` 展示从物品到规划和市集的完整例子。[通货制作后台](docs/modules/crafting.md)维护独立规划快照，本机服务按 `planId` 恢复并复验已选步骤，当前仅提供本机 API。
