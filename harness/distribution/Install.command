#!/bin/sh
# Use only the installed official application's runtime. No system Node or download.
academyKit=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P) || exit 1
academyAppPath=${QICHENG_HARNESS_APP:-}
if [ -z "$academyAppPath" ]; then
  for academyCandidate in "$HOME/Applications/DeepSeek Harness.app" '/Applications/DeepSeek Harness.app'; do
    if [ -f "$academyCandidate/Contents/MacOS/DeepSeek Harness" ]; then academyAppPath=$academyCandidate; break; fi
  done
fi
if [ -z "$academyAppPath" ] || [ ! -f "$academyAppPath/Contents/MacOS/DeepSeek Harness" ]; then
  printf '%s\n' '没有找到官方 DeepSeek Harness。请先从 https://www.deepseek.com/download/ 安装客户端，再完整解压本包重试。无需另装 Node。'
  academyExit=1
else
  ELECTRON_RUN_AS_NODE=1 "$academyAppPath/Contents/MacOS/DeepSeek Harness" --expose-internals "$academyKit/install.cjs" --app "$academyAppPath" --kit "$academyKit"
  academyExit=$?
fi
if [ -t 0 ]; then printf '\n%s' '按回车键关闭此窗口…'; read -r academyIgnored; fi
exit "$academyExit"
