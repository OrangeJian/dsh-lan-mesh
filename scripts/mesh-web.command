#!/bin/zsh
set -eu
export PATH="$HOME/.local/share/dsh-runtime/bin:$PATH"
cd "${0:A:h}"
read "peer?对端节点 ID（首次启动留空，之后留空保留原配对）："
node prepare-mesh-web.mjs "$peer"
read -rs "secret?两台设备使用相同的临时共享密钥（至少 16 个非空白字符，输入隐藏）："
echo
if [[ ${#secret} -lt 16 || "$secret" == *[[:space:]]* ]]; then echo '密钥过短或含空白，请重新启动'; exit 1; fi
export DSH_HOME="$HOME/.dsh-mesh-acceptance-100" DSH_LAN_MESH_SECRET="$secret"
exec dsh web --host 127.0.0.1 --port 0
