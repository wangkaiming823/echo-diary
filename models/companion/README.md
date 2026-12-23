# 小云朵的中文对话模型

本目录保留可重现的训练材料和导出工具。产品不读取这些文本文件。线上用 [Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B) 和四个独立的 LoRA 适配器，量化基础权重来自 [Unsloth](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF)。基础模型和本目录的训练材料、导出文件采用 [Apache 2.0](LICENSE)。本项目修改了模型的对话行为，原作者没有参与本项目的微调。

## 这些数据从哪来

四组共 1,983 条中文虚构对话，无用户数据或线上日志。每行以竖线分隔用途、前一次片段、当前片段和目标回应。每个文件固定乱序后留出四条，其余按四条一批训练，不足一批的尾部丢弃。第一阶段从解量化的 Q4_K_M 权重开始。后三组分别从第一阶段的同一份适配器继续，使用解量化的 Q6_K 权重。线上统一用 Q6_K。只优化回答部分，引用由原文截取。

| 目录 | 条数 | 验证留出 | 部署检查点 | 用途 |
| --- | ---: | ---: | --- | --- |
| samples | 1,715 | 76 | 409 | 写完后的回应和关联问题 |
| quiet | 104 | 4 | 50 | 一句简短的陪伴 |
| paired | 84 | 4 | 40 | 对比两次经历 |
| return | 80 | 4 | 38 | 询问约定的进展 |

四个适配器的输出均为生成结果。段落选择、事实过滤和路由由 [grounding.mjs](../../dist/api/_lib/runtime/grounding.mjs) 完成。仅从用户当次确认的最后一组中取材，回访只关注最新的一次。对照时如果没有两处可核实的细节，舍弃观察，重新尝试生成单独的问题。尝试次数有上限，失败后交还控制权。没有保存真实用户输入、不使用历史回复来训练，也没有从语料库检索原句作为兜底。

## 本地复现

在 Apple Silicon、Python 3.12 和本目录下运行下面的命令。下载脚本比对 SHA-256，模型文件、运行目录和中间权重不入库。

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python prepare.py
python mirror.py Qwen3-0.6B-Q4_K_M.gguf --out m3q4
python mirror.py Qwen3-0.6B-Q6_K.gguf --out m3q6
python train.py --model m3q4 --data samples --out runs/first
python train.py --model m3q6 --data quiet --init runs/first/step-0409.safetensors --rate .000078 --epochs 3 --save 25 --out runs/quiet
python train.py --model m3q6 --data paired --init runs/first/step-0409.safetensors --rate .000075 --epochs 4 --save 20 --out runs/paired
python train.py --model m3q6 --data return --init runs/first/step-0409.safetensors --rate .000059 --epochs 2 --save 19 --out runs/return
python convert.py runs/first/step-0409.safetensors runs/cloud.gguf
python convert.py --base Qwen3-0.6B-Q6_K.gguf runs/quiet/step-0050.safetensors runs/quiet.gguf
python convert.py --base Qwen3-0.6B-Q6_K.gguf runs/paired/step-0040.safetensors runs/review.gguf
python convert.py --base Qwen3-0.6B-Q6_K.gguf runs/return/step-0038.safetensors runs/return.gguf
```

固定种子 4117，LoRA 秩 8，缩放 4，最后 20 层的注意力和前馈投影共 3,604,480 个训练参数。不同 Metal 版本的数值结果可能不同。每个导出文件须通过结构检查并接受单独的场景评估。替换部署文件时，更新 [运行时](../../dist/api/_lib/runtime/local-model.mjs) 的摘要，再从仓库根目录执行 `node --test server/test/{grounding,companion-api}.test.js`。发布前要核对担心与结果、说话人、否定、失约、时间跨度和取消授权。

## 局限

小模型更适合中文短句。它可能漏掉长文细节、混淆主语或误判情绪。不能把预测当成用户的真实经历。验证集用于比较训练进度，无法证明模型对所有场景都理解准确。服务端只缓存模型文件，不保存上下文。长期记忆来自设备上可核对、可撤销的日记关联。
