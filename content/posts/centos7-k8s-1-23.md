---
title: "CentOS 7.9 部署 Kubernetes 1.23"
date: 2026-12-22T20:00:00+08:00
slug: "centos7-k8s-1-23"
summary: "在 CentOS 7.9 上用 kubeadm 搭建一主两节点的 Kubernetes 1.23 集群：从基础环境、Docker 与组件安装，到 kubeadm init 与 flannel 网络插件。"
tags: ["Kubernetes", "CentOS", "运维"]
series: ["K8s 部署笔记"]
---

> **注意**：CentOS 7 已于 2024-06-30 停止维护，Kubernetes 1.23 也早已 EOL。本文作为历史部署记录保留，生产环境请改用受支持的版本（如 Rocky Linux 9 + 较新的 K8s）。

一篇完整的 kubeadm 部署记录：三台 CentOS 7.9 虚拟主机，一主两节点，K8s 版本锁定 1.23.17。以下命令除特别说明外，**均需在全部节点执行**。

## 1 硬件准备

按官方推荐，节点可使用 Ubuntu 或 CentOS，本文选择 CentOS 7。节点最低配置：2 核 CPU、2 GB 内存、20 GB 磁盘（master 节点建议 4 GB 内存起）。

| 角色     | 主机名        | IP            |
| ------ | ---------- | ------------- |
| master | k8s-master | 192.168.20.11 |
| node1  | k8s-node1  | 192.168.20.12 |
| node2  | k8s-node2  | 192.168.20.13 |

## 2 基础准备

### 2.1 配置主机名

```bash
# 在 master 节点执行
hostnamectl set-hostname k8s-master

# 在 node1 节点执行
hostnamectl set-hostname k8s-node1

# 在 node2 节点执行
hostnamectl set-hostname k8s-node2
```

### 2.2 配置 hosts

```bash
cat >> /etc/hosts <<'EOF'
192.168.20.11 k8s-master
192.168.20.12 k8s-node1
192.168.20.13 k8s-node2
EOF
```

### 2.3 关闭防火墙

```bash
systemctl disable --now firewalld
```

### 2.4 关闭 SELinux

```bash
setenforce 0
sed -i 's/^SELINUX=.*/SELINUX=disabled/' /etc/selinux/config
```

`setenforce 0` 立即生效但重启后失效；配置文件里的 `disabled` 需要重启系统才真正生效。

### 2.5 清除 iptables 规则

```bash
iptables -F
iptables -X
iptables -t nat -F
iptables -t nat -X
iptables -t mangle -F
iptables -t mangle -X
iptables -P INPUT ACCEPT
iptables -P FORWARD ACCEPT
iptables -P OUTPUT ACCEPT
```

> 提示：把默认策略设为 `ACCEPT` 适用于内网实验环境。在公网服务器上这样做等于临时敞开防火墙，请谨慎。

### 2.6 关闭交换分区

```bash
swapoff -a
sed -i '/swap/ s/^\(.*\)$/#\1/g' /etc/fstab
```

### 2.7 加载内核模块

```bash
modprobe br_netfilter
modprobe overlay
modprobe ip_vs
modprobe ip_vs_rr
modprobe ip_vs_wrr
modprobe ip_vs_sh
modprobe nf_conntrack

cat <<'EOF' > /etc/modules-load.d/k8s-modules.conf
br_netfilter
overlay
ip_vs
ip_vs_rr
ip_vs_wrr
ip_vs_sh
nf_conntrack
EOF
```

### 2.8 配置内核参数

```bash
cat <<'EOF' | tee /etc/sysctl.d/k8s.conf
net.bridge.bridge-nf-call-ip6tables = 1
net.bridge.bridge-nf-call-iptables = 1
net.ipv4.ip_forward = 1
vm.swappiness = 0
EOF

# 立即生效
sysctl --system
```

## 3 软件安装

### 3.1 配置并更新软件源

```bash
bash <(curl -sSL https://linuxmirrors.cn/main.sh)
```

### 3.2 安装并配置 chrony

```bash
yum install -y chrony

# 在 master 节点执行
sed -i 's/^server/#&/' /etc/chrony.conf
cat >> /etc/chrony.conf <<'EOF'
server ntp1.aliyun.com iburst minpoll 4 maxpoll 10
server ntp2.aliyun.com iburst minpoll 4 maxpoll 10
server ntp3.aliyun.com iburst minpoll 4 maxpoll 10
allow all
EOF

# 在 node 节点执行
sed -i 's/^server/#&/' /etc/chrony.conf
echo "server k8s-master iburst" >> /etc/chrony.conf

systemctl enable --now chronyd
```

### 3.3 安装并配置 Docker

推荐 Docker `20.10.24` 版本。

```bash
bash <(curl -sSL https://linuxmirrors.cn/docker.sh)

# 安装脚本可能已启动 Docker，先停掉，待配置写好后再一次性启动
systemctl stop docker

cat <<'EOF' > /etc/docker/daemon.json
{
  "exec-opts": ["native.cgroupdriver=systemd"]
}
EOF

# 设置开机自启并按新配置启动（只启动这一次）
systemctl enable --now docker

# 确认输出为 Cgroup Driver: systemd
docker info | grep "Cgroup Driver"
```

> 两个容易踩的坑：`daemon.json` 是整体覆盖写入，如果安装脚本已经配置了镜像加速，需要把原有字段一并保留；另外 kubelet 1.23 默认使用 `systemd` 驱动，Docker 必须与之保持一致，否则 `kubeadm init` 会报 cgroup driver 不一致而失败。

### 3.4 安装 K8s 组件

```bash
cat <<'EOF' > /etc/yum.repos.d/kubernetes.repo
[kubernetes]
name=Kubernetes
baseurl=https://mirrors.aliyun.com/kubernetes/yum/repos/kubernetes-el7-x86_64/
enabled=1
gpgcheck=1
repo_gpgcheck=1
gpgkey=https://mirrors.aliyun.com/kubernetes/yum/doc/yum-key.gpg https://mirrors.aliyun.com/kubernetes/yum/doc/rpm-package-key.gpg
EOF

yum install -y kubectl-1.23.17 kubeadm-1.23.17 kubelet-1.23.17
systemctl enable --now kubelet
```

此时 kubelet 会因为缺少 `/var/lib/kubelet/config.yaml` 而不断重启，属于正常现象，等 `kubeadm init` 或 `kubeadm join` 生成配置后就会恢复。

## 4 集群部署

### 4.1 初始化集群

在 master 节点执行：

```bash
kubeadm init \
  --apiserver-advertise-address=192.168.20.11 \
  --image-repository registry.aliyuncs.com/google_containers \
  --service-cidr=10.1.0.0/16 \
  --pod-network-cidr=10.244.0.0/16 \
  --kubernetes-version 1.23.17
```

初始化成功后，配置 kubectl 凭据：

```bash
mkdir -p $HOME/.kube
sudo cp -i /etc/kubernetes/admin.conf $HOME/.kube/config
sudo chown $(id -u):$(id -g) $HOME/.kube/config
```

然后在两个 node 节点执行 `kubeadm join`（token 和 hash 以 init 输出的实际值为准）：

```bash
kubeadm join 192.168.20.11:6443 \
  --token <init 输出的 token> \
  --discovery-token-ca-cert-hash sha256:<init 输出的 hash>
```

### 4.2 安装网络插件

在 master 节点执行：

```bash
kubectl apply -f https://github.com/flannel-io/flannel/releases/latest/download/kube-flannel.yml
```

> 这里用的是 flannel 官方 release 的最新清单，默认 Pod 网段为 `10.244.0.0/16`，与 4.1 的 `--pod-network-cidr` 一致；如果更换 Pod 网段，需要先下载清单并修改其中的 `net-conf.json`。另外最新清单的镜像托管在 `ghcr.io`，内网拉取失败时可改用对应历史 release 的清单或提前导入镜像。

等待所有节点就绪：

```bash
kubectl get nodes
kubectl get pods -n kube-flannel
```

三个节点状态均为 `Ready`、flannel Pod 全部 `Running`，集群即部署完成。

> 若遇到跨节点 Pod 无法通信，检查各节点的 `iptables -P FORWARD` 是否被 Docker 改回 `DROP`；实验环境可执行 `iptables -P FORWARD ACCEPT` 临时放行。
