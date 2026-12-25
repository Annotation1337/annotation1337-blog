---
title: "用 LocalStack 在本地练 AWS：S3 与 IAM 备赛笔记"
date: 2026-12-25T14:11:00+08:00
slug: "aws-s3-iam-localstack"
summary: "用 LocalStack 在本地虚拟机免费练习 AWS：分清 aws 与 awslocal，实操 S3 桶、对象与标签，以及 IAM 策略 JSON、挂载与密钥测试，附常见报错与本地模拟器避坑。"
tags: ["AWS", "LocalStack", "S3", "IAM"]
series: ["AWS 备赛笔记"]
---

云计算备赛的 Day 1–2 笔记，整理自 2026-12-25 的本地实操记录。主题是用免费的本地方案模拟 AWS，把 **S3 对象存储**和 **IAM 权限管理**的命令行与策略写法跑通。

> **实验环境**：VMware 虚拟机（`192.168.20.11`，CentOS 7，root 用户），本地命令行工具 `aws-cli 2.44.8` + `awslocal`。
> **云平台**：LocalStack（容器 `localstack-localstack-1`，端口 `4566`，已开通 30 天 Ultimate 试用）。
> **完成范围**：S3 基础与标签、IAM 命令与策略 JSON、用户与策略挂载关系。本地模拟器在权限拦截上的实测缺陷见文末避坑说明。

---

## 1 先分清 4 个名词：AWS、LocalStack、`aws`、`awslocal`

| 名词 | 是什么 | 数据建在哪 | 花不花钱 |
| --- | --- | --- | --- |
| **AWS** | 亚马逊真实云计算平台 | 亚马逊全球机房 | 花钱（NAT 网关、ALB、EC2、RDS 等按小时或流量计费） |
| **LocalStack** | 跑在本地 Docker 容器里的“模拟 AWS”服务器 | 本地虚拟机容器里 | 不花钱 |
| **`aws`** | AWS 官方命令行工具（CLI）本体，默认连接真 AWS | 取决于是否带 `--endpoint-url` | 连真 AWS 会花钱 |
| **`awslocal`** | 套在 `aws` 外面的快捷壳子，自动补本地地址 `http://localhost:4566`、假密钥 `test/test` 和默认区域 `us-east-1` | 本地 LocalStack | 不花钱 |

**两条安全铁律：**

1. 练本地一律用 `awslocal`（或显式给 `aws` 加 `--endpoint-url`）。裸敲 `aws` 会连真亚马逊，手滑可能真扣费。
2. 在 LocalStack 里，`awslocal` 用的 `test` 密钥代表**根管理员（Root）**，IAM 策略管不住它。

## 2 Day 1：S3 对象存储

S3 可以理解成“云端网盘”。命令格式记一个公式就够：**工具 + 服务 + 动作 + 参数**。

### 2.1 核心名词

- **S3 = Simple Storage Service**：Simple（简单）+ Storage（存储）+ Service（服务），三个单词首字母都是 S，所以叫 S3。
- **Bucket（桶）**：顶层存储空间。桶名要求小写字母、数字、点、横杠，不带空格和斜杠。
- **Object（对象）**：传进桶里的具体文件。
- **Key（键）**：文件在桶里的路径名字符串（如 `orders/a.json`）。桶里的“文件夹”只是 Key 里带了 `/`，并不是真正的目录。

### 2.2 `s3` 与 `s3api` 的区别

以 `awslocal s3 mb s3://my-bucket` 为例：`awslocal` 指定操作本地 LocalStack，`s3` 指定服务，`mb`（make bucket）是建桶动作，`s3://my-bucket` 是桶地址。其中 `s3` 和 `s3api` 的参数写法完全不同：

| 对比项 | `s3`（高级封装命令） | `s3api`（底层完整接口） |
| --- | --- | --- |
| 桶的写法 | 完整地址：`s3://桶名/文件` | 独立参数：`--bucket 纯桶名`（**禁止带 `s3://`**），文件路径用 `--key` |
| 常用动作 | `mb`（建桶）、`cp`（复制）、`ls`（列表）、`rm`（删文件）、`mv`（移动）、`rb`（删桶） | `put-bucket-tagging`（写桶标签）、`get-bucket-tagging`（读桶标签）、桶策略、版本控制等 |

### 2.3 日常操作命令

```bash
# 建桶 / 查看所有桶 / 查看桶里文件
awslocal s3 mb s3://yujiacheng-lab01
awslocal s3 ls
awslocal s3 ls s3://yujiacheng-lab01

# 上传 / 下载（cp 是复制，源文件保留）
echo "hello cloud" > hello.txt
awslocal s3 cp hello.txt s3://yujiacheng-lab01/hello.txt
awslocal s3 cp s3://yujiacheng-lab01/hello.txt hello-back.txt

# 移动（mv = 复制 + 删除源文件！从云上 mv 到本地后，云上的文件会被删掉）
awslocal s3 mv s3://yujiacheng-lab01/hello.txt .

# 批量处理“文件夹/前缀”下的内容必须加 --recursive（递归）
awslocal s3 cp 本地目录 s3://桶名/前缀 --recursive

# 生成预签名下载链接（限时有效，凭链接下载私有文件，输出带 X-Amz-Signature 的长网址）
awslocal s3 presign s3://桶名/文件

# 删除桶：rb 只能删空桶（非空报 BucketNotEmpty）；--force 连内容带桶强删
awslocal s3 rb s3://桶名
awslocal s3 rb s3://桶名 --force
```

注意最后那条 `mv`：实测把 `s3://yujiacheng-lab01/hello.txt` 移动到本地目录 `.` 后，本地确实拿到了文件，但再 `ls` 桶时已经是空的——因为源对象被一并删除了。

### 2.4 给桶打标签（Tagging）

对应比赛里的“项目管理 / 归属”类题目：

```bash
awslocal s3api put-bucket-tagging --bucket yujiacheng-lab01 \
  --tagging 'TagSet=[{Key=Project,Value=Competition}]'
# put 成功通常无输出（静默成功），用 get 验证：

awslocal s3api get-bucket-tagging --bucket yujiacheng-lab01
```

成功返回：

```json
{
  "TagSet": [
    {
      "Key": "Project",
      "Value": "Competition"
    }
  ]
}
```

- 参数名**区分大小写**：必须写 `Key` 和 `Value`，不能写小写 `key`、`value`。
- 题目要求什么标签名和值，**大小写一字不差**地填。

## 3 Day 2：IAM 权限管理

### 3.1 三个核心概念（Linux 类比）

| 概念 | 人话解释 | Linux 类比 |
| --- | --- | --- |
| **IAM User（用户）** | 能调用 API 的子账号（区别于最高管理员 Root） | 普通系统用户（`useradd alice`） |
| **IAM Policy（策略）** | 写“允许/拒绝干什么事”的 JSON 规则文件，挂到用户或角色身上 | `sudoers` 权限规则文件 |
| **IAM Role（角色）** | 一顶“角色帽”，服务（如 EC2、Lambda）戴上后临时获得权限，避免在代码里写死 Access Key | `sudo -i` 临时切换身份 |

### 3.2 IAM 判权三条规则

1. **默认全拒（Implicit Deny）**：没有任何策略写 `Allow` 允许这件事，就拒绝。对应模拟结果 `implicitDeny`。
2. **有 Allow 才放行（Allow）**：至少有一条 `Allow` 命中，且没有任何 `Deny` 命中，放行。对应 `allowed`。
3. **显式 Deny 一票否决（Explicit Deny）**：只要有任意一张挂载的策略写了 `Deny` 命中该操作，**不管别处有多少 Allow（哪怕是 `s3:*`）都拒绝**。对应 `explicitDeny`。

> 排障联想：真 AWS 上明明给了 Allow 却报拒绝，优先排查是否有 `Deny` 藏在其他策略、权限边界（Permissions Boundary）或桶策略里。

### 3.3 Policy JSON 结构与 Resource 写法

口诀：**“版本、声明，每条三件事：准不准、干啥、对谁。”**

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket", "s3:GetObject"],
      "Resource": [
        "arn:aws:s3:::yujiacheng-iam-lab",
        "arn:aws:s3:::yujiacheng-iam-lab/*"
      ]
    }
  ]
}
```

- **5 个核心键名**：`Version`（固定 `"2012-10-17"`）、`Statement`（数组，可放多条规则）、`Effect`（`Allow` 或 `Deny`）、`Action`、`Resource`。
- **Action 规律**：格式是 `服务名:动词`。
  - S3：`s3:ListBucket`（列目录）、`s3:GetObject`（下载/读文件）、`s3:PutObject`（上传/写文件）、`s3:DeleteObject`（删文件）。
  - DynamoDB：`dynamodb:GetItem`（查一行）、`dynamodb:PutItem`（写一行）。
  - Lambda：`lambda:InvokeFunction`（调用函数）。
- **Resource（ARN）结构**：通用格式为 `arn:aws:服务:区域:账号ID:具体资源`。
  - S3 特例（区域、账号留空）：`arn:aws:s3:::桶名`
  - IAM 特例（区域留空）：`arn:aws:iam::000000000000:policy/策略名`（LocalStack 默认账号 ID 是 `000000000000`）
- **高频易错点——为什么 Resource 经常要写两行**：
  - `arn:aws:s3:::桶名`（不带 `/*`）代表**桶本身**，对应 `s3:ListBucket`。
  - `arn:aws:s3:::桶名/*`（带 `/*`）代表**桶里的所有文件**，对应 `GetObject`、`PutObject`、`DeleteObject`。
  - 少写哪一行，对应的操作就会落入默认拒绝。

### 3.4 IAM 实操命令

```bash
# 查看类：IAM 没有 ls 简写，统一用 list-复数（--scope Local 只看自己建的策略，避免上千条内置策略刷屏）
awslocal iam list-users
awslocal iam list-policies --scope Local
awslocal iam list-attached-user-policies --user-name alice

# 1. 建用户
awslocal iam create-user --user-name alice

# 2. 写策略文件（用 heredoc 写入保证引号干净；写完先自查 JSON 语法）
cat > readonly.json << 'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket", "s3:GetObject"],
      "Resource": [
        "arn:aws:s3:::yujiacheng-iam-lab",
        "arn:aws:s3:::yujiacheng-iam-lab/*"
      ]
    }
  ]
}
EOF
python3 -m json.tool readonly.json

# 用 file:// 读取本地文件创建策略（绝对路径写成 file:///root/readonly.json）
awslocal iam create-policy --policy-name ReadOnlyS3Lab --policy-document file://readonly.json

# 3. 挂载策略到用户，并验证挂载结果
awslocal iam attach-user-policy --user-name alice \
  --policy-arn arn:aws:iam::000000000000:policy/ReadOnlyS3Lab

awslocal iam list-attached-user-policies --user-name alice
awslocal iam get-policy --policy-arn arn:aws:iam::000000000000:policy/ReadOnlyS3Lab \
  --query 'Policy.AttachmentCount'

# 查看策略实际内容（核对线上跑的策略文档跟本地写的是否一致）
awslocal iam get-policy-version \
  --policy-arn arn:aws:iam::000000000000:policy/ReadOnlyS3Lab \
  --version-id v1

# 4. 给用户发 Access Key（程序或 CLI 登录用的密钥对：AccessKeyId + SecretAccessKey）
awslocal iam create-access-key --user-name alice
```

### 3.5 用子用户密钥测试（裸 `aws` 连 LocalStack）

`awslocal` 会强制使用 `test` 管理员密钥。要模拟某个子用户，必须自己 `export` 该用户的密钥环境变量，并用 `aws` 显式加 `--endpoint-url` 指向本地：

```bash
export AWS_ACCESS_KEY_ID=粘贴AccessKeyId
export AWS_SECRET_ACCESS_KEY=粘贴SecretAccessKey
export AWS_DEFAULT_REGION=us-east-1

# 查“我是谁”（返回 Arn 为 ...:user/alice 即身份切换成功）
aws --endpoint-url http://localhost:4566 sts get-caller-identity

# 用完清理环境变量（或者直接关掉当前 SSH 窗口重开）
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION
```

上面必须 `export AWS_DEFAULT_REGION=us-east-1`，因为裸 `aws` 不像 `awslocal` 那样自动补默认区域，不带区域会报 `NoRegion`。

## 4 常见报错与排障速查

### 4.1 `InvalidClientTokenId` 与 `AccessDenied` 的区别

比赛排障第一眼先分清这两个报错，排查方向完全不同：

| 报错关键字 | 含义 | 排查方向 |
| --- | --- | --- |
| `InvalidClientTokenId`（安全令牌无效） | **身份不对**：密钥本身无效、已删除或过期，或者拿本地生成的假密钥去连了真 AWS | 检查密钥对不对、是否过期、endpoint 是不是连错了地方 |
| `AccessDenied`（访问被拒绝） | **人对了，事不让干**：密钥有效、身份确认无误，但 IAM 策略没允许，或存在显式 Deny | 检查 Policy 的 Action、Resource、Effect，排查是否有显式 Deny |

### 4.2 实操踩坑汇总

| 报错 / 现象 | 原因 | 解决办法 |
| --- | --- | --- |
| `pip: command not found` | 系统只有 `pip3`，没建 `pip` 命令别名 | 统一用 `pip3` |
| `No such file or directory: b'/root/bin/aws'` | `awslocal` 只是壳子，系统里没装 `aws` 本体 | 安装官方 AWS CLI v2 |
| 解压后 `./aws/install: Permission denied` | `python3 -m zipfile -e` 解压会丢失可执行权限 | `chmod -R 755 aws` 后执行 `./aws/install --update` |
| `chown: invalid user` | `chown`（改属主用户）和 `chmod`（改权限）混用、参数写反 | 改权限用 `chmod 755 文件`；`chown` 后面接的是用户名 |
| `awslocal` 打印大片 `deprecated` 警告 | 工具作者在推荐新工具 `lstk`，不是报错 | 看到 `Continuing...` 就会正常执行；调试时也可临时用 `2>/dev/null` 屏蔽 stderr（**真报错也会被吞掉，慎用**） |
| `aws help` 或 `aws s3 help` 输出空白 | CentOS 精简版缺 `groff` 文档渲染工具 | 用子命令自带帮助：`aws s3 mb --help`（两个横杠） |
| 裸 `aws` 报 `Unable to locate credentials` | 裸 `aws` 去找真 AWS 密钥，本地没配置 | 练本地加 `--endpoint-url` 或用 `awslocal` |
| 裸 `aws` 报 `NoRegion` | 裸 `aws` 不知道连哪个区域 | 加 `--region us-east-1` 或 `export AWS_DEFAULT_REGION=us-east-1` |
| `s3 put-bucket-tagging` 报 `invalid choice` | 标签操作属于底层接口，高级 `s3` 命令里没有 | 改用 `s3api put-bucket-tagging` |
| `s3api` 报 `required: --bucket` | 把 `s3://桶名` 直接放在子命令后面了 | `s3api` 必须显式写 `--bucket 桶名` |
| `Invalid bucket name "s3://..."` | `--bucket` 参数里多写了 `s3://` 前缀 | 只写纯桶名，如 `--bucket yujiacheng-lab01` |
| `ambiguous option: --bucket`（在 `s3 ls` 上） | `s3 ls` 不接受 `--bucket`，参数写半截还会和其他选项歧义 | 改用 `s3 ls s3://桶名` |
| `MalformedPolicyDocument: Syntax errors` | 中文输入法全角标点混进 JSON（`：`、`，`、`“”`），或行间漏英文逗号 | 切英文输入法再写 JSON；提交前先跑 `python3 -m json.tool 文件` 自查 |
| `iam ls` 或 `iam list` 报 `invalid choice` | 除 `s3` 外大部分服务没有 `ls` 简写 | 用 `list-users`、`list-policies`（EC2 特殊，查看叫 `describe-instances`） |
| Resource Browser 网页 S3 报 `Network Failure`、图标全 offline | 一是浏览器访问 `https://192.168.20.11:4566` 时，自签名证书只签给 `localhost.localstack.cloud`，域名不匹配；二是未调用过的服务懒加载未启动 | 浏览器新标签打开该地址，在证书警告页点“高级 → 继续前往”信任后刷新；服务状态以 `awslocal s3 ls` 实测为准 |
| LocalStack 开 `ENFORCE_IAM=1` 后 `Deny` 不拦截，`simulate-principal-policy` 还把明确有 `Allow` 的操作误判成 `explicitDeny` | 实测 LocalStack `2026.12.2`（Ultimate 试用）的 IAM 权限网关和策略模拟器均存在缺陷；`PERSISTENCE=1` 在容器重建时也可能丢未落盘数据 | **本地只练命令、JSON 语法和挂载关系；权限拦截效果必须在真 AWS 上验证**。移除 `ENFORCE_IAM` 环境变量保持环境干净：删掉 compose 里该行后执行 `docker compose up -d` |

### 关于本地权限模拟的结论

LocalStack 适合用来练 **IAM 资源命令、策略 JSON 语法和挂载关系**，但本文实测中，开了 `ENFORCE_IAM=1` 后既出现过网关层不拦截 `Deny`（alice 仍能删、传文件），也出现过策略模拟器把有 `Allow` 的 `s3:GetObject` 误判为 `explicitDeny` 的情况。

因此，**权限到底放不放行，最终要以真 AWS 为准**。在真 AWS 上用 `aws iam simulate-principal-policy` 或控制台 IAM Policy Simulator 验证时，重点核对 `--policy-source-arn`、`--action-names`、`--resource-arns` 参数和返回结果里的 `MatchedStatements`（命中了哪条策略语句）。

## 5 当前进度与后续计划

**已完成：**

- 环境打通：`aws` CLI v2 安装、`awslocal` 可用，LocalStack 试用激活。
- S3：建桶、上传、列表、下载、`mv` 行为验证、标签读写、`rb` 删除与常见报错排坑。
- IAM：Policy JSON 结构与 Resource 写法、用户和策略的增挂查命令、Access Key 导出与子用户身份切换测试。

**下一步计划：**

1. 准备一个有真实权限的 AWS 训练账号，用来验证权限拦截、VPC 网络、ALB 健康检查等在本地模拟器里不可靠的功能。
2. 核对备赛范围里几个待确认的考点细节：
   - 网络流量镜像类题目的英文原题是否对应 **VPC Traffic Mirroring**。
   - CI/CD 考查范围是 `CodePipeline + CodeBuild + CodeDeploy` 全链路还是单点服务。
   - 手写 Python HTTP 网关是否规定了 URL 路径格式（如 `/api/...`）与响应 JSON 字段。
3. 下一课准备练 **DynamoDB**（键值型数据库），先认三个词：`Table`（表）、`Item`（一条记录）、`Partition Key`（分区键，类似学号用来唯一定位一行）。目标是在本地建一张 `Orders` 表，按 `orderId` 写入并查出一条订单 JSON——本地 LocalStack 对 DynamoDB 的基础 CRUD 支持比较稳定。
