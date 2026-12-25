---
title: "用 LocalStack 在本地练 AWS：S3 与 IAM 备赛笔记"
date: 2026-12-25T14:11:00+08:00
slug: "aws-s3-iam-localstack"
summary: "用 LocalStack 在本地虚拟机免费练习 AWS：分清 aws 与 awslocal，实操 S3 桶、对象与标签，以及 IAM 策略 JSON、挂载与密钥测试，附常见报错与本地模拟器避坑。"
tags: ["AWS", "LocalStack", "S3", "IAM"]
series: ["AWS 备赛笔记"]
---

云计算备赛的 Day 1–2 实操记录，整理自 2026-12-25 的本地学习过程。主题很明确：用免费的本地方案模拟 AWS，把 **S3 对象存储** 和 **IAM 权限管理** 的命令行与策略写法跑通，同时摸清 LocalStack 到底能信到哪一步。

> **备赛背景**：目标赛事是第四届全国技能大赛江苏省选拔赛云计算赛道（世赛选拔项目）。省人社厅通知明确 **2027-01-10 前**公布技术文件和样题、**2027-01-30 前**原则上完赛；2025 年第三届国赛云计算平台为 AWS，现阶段按“主练真 AWS + LocalStack 当命令行沙盒”准备，最终以官方技术文件为准。
>
> **实验环境**：VMware 虚拟机（`192.168.20.11`，CentOS 7，root 用户），本地工具 `aws-cli 2.44.8` + `awscli-local 0.23.0`（命令 `awslocal`）。
>
> **云平台**：LocalStack（容器 `localstack-localstack-1`，端口 `4566`，已开通 30 天 Ultimate 试用）。
>
> **完成范围**：S3 基础与桶标签、IAM 命令与策略 JSON、用户与策略挂载关系、子用户密钥切换；本地权限拦截的实测缺陷见「五、踩坑与排障」。

---

## 一、实验概览

这一轮先解决两件事：**把 S3 与 IAM 的 CLI 参数、JSON 写法练成肌肉记忆**，同时**摸清 LocalStack 的能力边界**，避免把“本地跑通”误当成“比赛能拿分”。

| 项目 | 内容 |
|---|---|
| 练习目标 | 用本地模拟器免费练熟 AWS CLI 参数、S3 对象操作和 IAM 策略写法 |
| 动手内容 | Day 1：S3 建桶、上传下载、标签；Day 2：IAM 用户、策略 JSON、挂载、Access Key 身份切换 |
| 实际产出 | S3 桶 `yujiacheng-lab01`、`yujiacheng-iam-lab`；IAM 用户 `alice`；策略 `ReadOnlyS3Lab`、`DenyDeleteS3Lab` |
| 验证程度 | 所有命令均在虚拟机上实际执行；LocalStack 对 IAM 的放行/模拟结果做了对照实验，结论见第三节 |

**这次做得好的地方：**

- 没有按 AWS 服务目录挨个啃，而是从比赛最常考的 S3 和 IAM 切入，每个知识点都落到“可复制的命令 + 能被验证的输出”。
- 遇到报错先看原文再定位原因，最后沉淀成排障表，而不是停留在“再敲一遍试试”。
- 发现 LocalStack 的权限拦截与真 AWS 不一致后，及时把结论限定为“本地只练命令和语法”，没有自欺欺人地反复重试。

**三条关键结论：**

1. `awslocal` 只是套在 `aws` 外面的本地壳子；真比赛要用官方 `aws` + 真凭证与区域，裸敲 `aws` 前先确认 endpoint，避免误连真 AWS 产生费用。
2. S3 的 `s3` 与 `s3api` 是两套参数体系：前者用 `s3://桶名/键`，后者用 `--bucket 纯桶名`、`--key 键名`。
3. IAM 的 Policy JSON 和挂载流程可以在本地练，但**权限是否真的被拦截，LocalStack `2026.12.2` 的实测结果不可信，必须用真 AWS 验证**。

---

## 二、先分清 4 个名词：AWS、LocalStack、`aws`、`awslocal`

| 名词 | 是什么 | 数据建在哪 | 花不花钱 |
| --- | --- | --- | --- |
| **AWS** | 亚马逊真实云计算平台 | 亚马逊全球机房 | 花钱（NAT 网关、ALB、EC2、RDS 等按小时或流量计费） |
| **LocalStack** | 跑在本地 Docker 容器里的“模拟 AWS”服务器 | 本地虚拟机容器里 | 不花钱 |
| **`aws`** | AWS 官方命令行工具（CLI）本体，默认连接真 AWS | 取决于是否带 `--endpoint-url` | 连真 AWS 会花钱 |
| **`awslocal`** | 套在 `aws` 外面的快捷壳子，自动补本地地址 `http://localhost:4566`、假密钥 `test/test` 和默认区域 `us-east-1` | 本地 LocalStack | 不花钱 |

**两条安全铁律：**

1. 练本地一律用 `awslocal`（或显式给 `aws` 加 `--endpoint-url`）。裸敲 `aws` 会连真亚马逊，手滑可能真扣费。
2. 在 LocalStack 里，`awslocal` 用的 `test` 密钥代表**根管理员（Root）**，IAM 策略管不住它。

---

## 三、Day 1：S3 对象存储（云端网盘）

S3 可以理解成“云端网盘”。命令格式记一个公式就够：**工具 + 服务 + 动作 + 参数**。

### 3.1 核心名词

- **S3 = Simple Storage Service**：Simple（简单）+ Storage（存储）+ Service（服务），三个单词首字母都是 S，所以叫 S3。
- **Bucket（桶）**：顶层存储空间。桶名要求小写字母、数字、点、横杠，不带空格和斜杠。
- **Object（对象）**：传进桶里的具体文件。
- **Key（键）**：文件在桶里的路径名字符串（如 `orders/a.json`）。桶里的“文件夹”只是 Key 里带了 `/`，并不是真正的目录。

### 3.2 `s3` 与 `s3api` 的区别

以 `awslocal s3 mb s3://my-bucket` 为例：`awslocal` 指定操作本地 LocalStack，`s3` 指定服务，`mb`（make bucket）是建桶动作，`s3://my-bucket` 是桶地址。其中 `s3` 和 `s3api` 的参数写法完全不同：

| 对比项 | `s3`（高级封装命令） | `s3api`（底层完整接口） |
| --- | --- | --- |
| 桶的写法 | 完整地址：`s3://桶名/文件` | 独立参数：`--bucket 纯桶名`（**禁止带 `s3://`**），文件路径用 `--key` |
| 常用动作 | `mb`（建桶）、`cp`（复制）、`ls`（列表）、`rm`（删文件）、`mv`（移动）、`rb`（删桶） | `put-bucket-tagging`（写桶标签）、`get-bucket-tagging`（读桶标签）、桶策略、版本控制等 |

### 3.3 日常操作命令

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

注意那条 `mv`：实测把 `s3://yujiacheng-lab01/hello.txt` 移动到本地目录 `.` 后，本地确实拿到了文件，但再 `ls` 桶时已经是空的——因为源对象被一并删除了。**要保留云端文件就用 `cp`。**

### 3.4 给桶打标签（Tagging）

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
- `put` 类命令通常静默成功，不要靠“没报错”判断，要再用 `get` 回读验证。

---

## 四、Day 2：IAM 权限管理

### 4.1 三个核心概念（Linux 类比）

| 概念 | 人话解释 | Linux 类比 |
| --- | --- | --- |
| **IAM User（用户）** | 能调用 API 的子账号（区别于最高管理员 Root） | 普通系统用户（`useradd alice`） |
| **IAM Policy（策略）** | 写“允许/拒绝干什么事”的 JSON 规则文件，挂到用户或角色身上 | `sudoers` 权限规则文件 |
| **IAM Role（角色）** | 一顶“角色帽”，服务（如 EC2、Lambda）戴上后临时获得权限，避免在代码里写死 Access Key | `sudo -i` 临时切换身份 |

### 4.2 IAM 判权三条规则

1. **默认全拒（Implicit Deny）**：没有任何策略写 `Allow` 允许这件事，就拒绝。对应模拟结果 `implicitDeny`。
2. **有 Allow 才放行（Allow）**：至少有一条 `Allow` 命中，且没有任何 `Deny` 命中，放行。对应 `allowed`。
3. **显式 Deny 一票否决（Explicit Deny）**：只要有任意一张挂载的策略写了 `Deny` 命中该操作，**不管别处有多少 Allow（哪怕是 `s3:*`）都拒绝**。对应 `explicitDeny`。

> 排障联想：真 AWS 上明明给了 Allow 却报拒绝，优先排查是否有 `Deny` 藏在其他策略、权限边界（Permissions Boundary）或桶策略里。

### 4.3 Policy JSON 结构与 Resource 写法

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

### 4.4 IAM 实操命令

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

### 4.5 用子用户密钥测试（裸 `aws` 连 LocalStack）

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

上面必须 `export AWS_DEFAULT_REGION=us-east-1`，因为裸 `aws` 不像 `awslocal` 那样自动补默认区域，不带区域会报 `NoRegion`。实测返回：

```json
{
  "UserId": "AIDA...",
  "Account": "000000000000",
  "Arn": "arn:aws:iam::000000000000:user/alice"
}
```

看到 `Arn` 末尾是 `user/alice`，就说明当前终端已经切换到子用户身份。

---

## 五、踩坑与排障（按优先级）

### 5.1 先分清两个权限报错：`InvalidClientTokenId` 与 `AccessDenied`

比赛排障第一眼先分清这两个报错，排查方向完全不同：

| 报错关键字 | 含义 | 排查方向 |
| --- | --- | --- |
| `InvalidClientTokenId`（安全令牌无效） | **身份不对**：密钥本身无效、已删除或过期，或者拿本地生成的假密钥去连了真 AWS | 检查密钥对不对、是否过期、endpoint 是不是连错了地方 |
| `AccessDenied`（访问被拒绝） | **人对了，事不让干**：密钥有效、身份确认无误，但 IAM 策略没允许，或存在显式 Deny | 检查 Policy 的 Action、Resource、Effect，排查是否有显式 Deny |

### 5.2 🔴 P0：会直接卡住实验的环境坑

1. **`pip: command not found`**
   - 原因：CentOS 7 上只有 `pip3`，没有 `pip` 别名。
   - 解决：统一用 `pip3 install awscli-local`。

2. **`awslocal` 装好了却报 `No such file or directory: b'/root/bin/aws'`**
   - 原因：`awslocal` 只是一层壳子，底层仍要调用 `aws` 本体。
   - 解决：另装官方 AWS CLI v2，最终版本 `aws-cli/2.44.8`。

3. **解压 AWS CLI 后 `./aws/install` 报 `Permission denied`**
   - 原因：`python3 -m zipfile -e` 解压会丢失可执行权限位。
   - 解决：先 `chmod -R 755 aws`，再执行 `./aws/install --update`。

4. **`chown: invalid user: './aws/install'`**
   - 原因：把 `chmod`（改权限）和 `chown`（改属主用户）混用、参数写反。
   - 解决：改权限用 `chmod 755 文件`；`chown` 后面接的是用户名。

5. **裸 `aws` 报 `Unable to locate credentials` 或 `NoRegion`**
   - 原因：裸 `aws` 默认去连真 AWS，本机没有真凭证，也没指定区域。
   - 解决：练本地用 `awslocal`；或给 `aws` 加 `--endpoint-url http://localhost:4566 --region us-east-1`，或 `export AWS_DEFAULT_REGION=us-east-1`。

6. **`aws help` / `aws s3 help` 输出空白**
   - 原因：CentOS 精简环境缺少 `groff` 文档渲染工具。
   - 解决：用子命令自带帮助，如 `aws s3 mb --help`（两个横杠）。

7. **`awslocal` 每次打印一大片 `deprecated` 警告**
   - 原因：工具作者在推荐新工具 `lstk`，这是警告不是报错。
   - 解决：看到 `Continuing...` 就会正常执行；调试时尽量别用 `2>/dev/null` 屏蔽，真报错也会被一起吞掉。

### 5.3 🟠 P1：S3 与 IAM 的高频易错点

1. **`s3 put-bucket-tagging` 报 `invalid choice`**
   - 原因：标签操作属于底层接口，高级 `s3` 命令里没有。
   - 解决：改用 `s3api put-bucket-tagging`。

2. **`s3api` 报 `required: --bucket`，或 `Invalid bucket name "s3://..."`**
   - 原因：把 `s3://桶名` 直接贴给了 `s3api`；`s3api` 需要显式写 `--bucket`，而且只接受纯桶名。
   - 解决：写 `--bucket yujiacheng-lab01`；`s3 ls` 不接受 `--bucket`，要写成 `s3 ls s3://桶名`。

3. **标签写入成功但读出来不是预期的键值**
   - 原因：`Key`、`Value` 大小写敏感，或值里多了空格。
   - 解决：严格按题目要求写 `Key=Project,Value=Competition`，再用 `get-bucket-tagging` 回读确认。

4. **`mv` 之后云端源文件消失**
   - 原因：`mv` 的语义是“移动”，等于复制后再删掉源对象。
   - 解决：要保留云端对象就用 `cp`；确认是“剪切”场景才用 `mv`。

5. **`MalformedPolicyDocument: Syntax errors`**
   - 原因：中文输入法的全角标点（`：`、`，`、`“”`）混进了 JSON，或行间漏了英文逗号。
   - 解决：切英文输入法重新写；提交前先跑 `python3 -m json.tool readonly.json` 自查语法。

6. **`iam ls` / `iam list` 报 `invalid choice`**
   - 原因：除了 `s3`，大部分服务没有 `ls` 这种简写。
   - 解决：用完整动作名，如 `iam list-users`、`iam list-policies --scope Local`；EC2 查看实例则是 `describe-instances`。

7. **Resource 只写了一条 ARN，列目录或下载被拒**
   - 原因：`arn:aws:s3:::桶名` 只覆盖桶本身（`s3:ListBucket`），`arn:aws:s3:::桶名/*` 才覆盖桶内对象（`GetObject` 等）。
   - 解决：两条 ARN 都写，再按最小权限原则分配 Action。

### 5.4 🟡 P2：LocalStack 本地的三个边界（实测记录）

1. **Resource Browser 网页报 `Network Failure`，服务图标大量 offline**
   - 原因一：浏览器访问 `https://192.168.20.11:4566` 时，LocalStack 的自签名证书只签给 `localhost.localstack.cloud`，与裸 IP 不匹配；原因二：未调用过的服务按需懒加载，显示 offline 不代表服务坏了。
   - 解决：浏览器新标签打开 `https://192.168.20.11:4566`，在证书警告页点“高级 → 继续前往”信任后刷新；服务是否正常以命令行 `awslocal s3 ls` 为准。

2. **`PERSISTENCE=1` 也挡不住重建容器时丢数据**
   - 现象：`compose.yaml` 里已经写了 `PERSISTENCE=1`，并配置了 `localstack-data:/var/lib/localstack` 数据卷；但为了加入 `ENFORCE_IAM=1` 而重建容器后，S3 桶和 IAM 用户都被清空，旧 Access Key 也随旧容器失效。
   - 应对：不要把“重启能恢复”当依赖；把环境写成可重复执行的脚本（如 `test-iam.sh`），十几秒内从零重建桶、用户、策略和密钥；重建后重开 SSH 窗口，重新 `export` 新密钥。
   - 备注：根因尚未完全确认，可能是重建时未优雅落盘，也可能是该版本持久化的限制。

3. **`ENFORCE_IAM=1` 不拦截 `Deny`，`simulate-principal-policy` 还会误判 `Allow`**
   - 现象：容器内 `docker exec env` 可见 `ENFORCE_IAM=1`，`sts get-caller-identity` 确认身份是 `arn:aws:iam::000000000000:user/alice`，`ReadOnlyS3Lab`（Allow `ListBucket`、`GetObject`）和 `DenyDeleteS3Lab`（Deny `DeleteObject`）也都挂载成功；但 `alice` 仍能删除 `secret.txt`、上传 `hack.txt`。改用 `iam simulate-principal-policy` 验证，连有 `Allow` 的 `s3:GetObject` 也被判成 `explicitDeny`。
   - 结论：在 LocalStack `2026.12.2`（Ultimate 试用）上，**IAM 网关拦截和策略模拟器都不可信**，这不是策略写错了。
   - 应对：本地只练 IAM 命令、JSON 语法和挂载关系；**权限拦截与判定结果必须去真 AWS 上用 `aws iam simulate-principal-policy` 或控制台 IAM Policy Simulator 验证**。环境恢复干净：删掉 `compose.yaml` 里的 `ENFORCE_IAM` 行后执行 `docker compose up -d`。

> **关于本地权限模拟的一句话结论**：LocalStack 适合用来练 IAM 资源命令、策略 JSON 语法和挂载关系，但权限到底放不放行，最终要以真 AWS 为准。到真 AWS 上验证时，重点核对 `--policy-source-arn`、`--action-names`、`--resource-arns` 三个参数，以及返回结果里的 `MatchedStatements`（命中了哪条策略语句）。

---

## 六、备赛路线：从这次实操到 5 周计划

### 6.1 为什么是“真 AWS 为主、LocalStack 为辅”

- 从公开信息看，2025 年第三届国赛云计算的比赛平台为 **AWS**，2026 年上海第 48 届世赛云计算项目的 Skill Presenter 为 **Amazon**；省选拔赛属于“世赛选拔项目”，通知要求原则上选用世赛技术支持单位或其签约授权机构。综合判断省选拔大概率沿用 AWS 与世赛题型，但**这只是推断，最终以 2027-01-10 前公布的技术文件为准**。
- LocalStack 在本地模拟 AWS 的 API，适合零成本练 CLI 参数、SDK 代码和模板语法；但 IAM 强制校验、真实网络、多可用区、ALB/ASG 扩缩等行为不是真云效果，不能拿“本地通了”判断比赛能得分。

### 6.2 学长透露的往届考点（待确认）

| 学长原话（语音转写） | 对应的内容 | 练习方式 |
| --- | --- | --- |
| 两天比赛，第二天全英文 | 第二天题面全英文，服务名和参数名要直接认英文 | 平时记英文命令与参数，每天读几段英文题面 |
| `dynamic DB`、一定要接触 `S3` | **DynamoDB**（语音转写错误）+ **S3** | S3 已练；DynamoDB 排为下一课 |
| 网络镜像流量拦截，可以用 `NC` | 可能是 **VPC Traffic Mirroring**（流量镜像），也可能是用 `nc` 监听端口/抓包验证（英文原词待确认） | `nc` 监听、端口探测、抓包验证 |
| AWS 的 JSON 配置：安全管理、项目管理、租户管理、权限管理 | 核心是 IAM Policy、S3/SQS 策略、资源标签 Tagging，以及 CodePipeline 流水线定义 JSON | 会读、会改 `Action`、`Resource`、`Condition`、`Tags` |
| 用 AWS pipeline 做 CI/CD | **CodePipeline** 总指挥 + **CodeBuild** 构建 + **CodeDeploy** 部署 | 记住 `pipeline.json`、`buildspec.yml`、`appspec.yml` 三种文件 |
| 手写 Python HTTP 网关：能响应就有基础分，数据正常再加分 | 写一个监听指定端口的 HTTP 服务，让裁判脚本 `curl` 能拿到响应；返回字段符合题目要求再拿高分 | Python 起 HTTP 服务、后台常驻、防火墙放行、按格式返回 JSON |

### 6.3 剩下的 5 周怎么排

| 时间 | 主攻目标 |
| --- | --- |
| **现在 — 12/31** | 确认报名资格和推荐名额；保持 `aws` CLI v2 可用；补 Linux/网络基础；在 LocalStack 上练熟 S3、IAM、DynamoDB、EC2/VPC 的 CLI 与 CloudFormation 基础模板 |
| **1/1 — 1/9** | 在真 AWS 上打通“双 AZ 的 ALB + ASG + EC2 + RDS/DynamoDB + S3”；练 SQS/SNS/Lambda 解耦；把同一架构写成 CloudFormation/Terraform 模板 |
| **1/10 — 1/16（最关键）** | 官方技术文件和样题公布当天精读：确认平台、区域、时长、软件白名单、交付物命名和评分表；砍掉样题不考的内容，100% 按样题重做 |
| **1/17 — 1/24** | 隔天一次限时整套模拟；故意改坏安全组、路由表、IAM 策略、Nginx 配置、目标组健康检查、启动模板、ASG 阈值、SQS 权限或 DNS，再在规定时间内定位并修复 |
| **1/25 — 赛前** | 只刷错题和薄弱模块；把排障思路练成条件反射；适应连续 6–8 小时高强度操作；备好合规的有线键鼠 |

**每个知识点的“四遍法”**：控制台手点一遍 → AWS CLI 敲一遍 → CloudFormation/Terraform 写一遍 → 故意改坏一个配置再修好一遍。只看视频等于没学。

---

## 七、当前进度与下一步计划

### 7.1 已完成

- **环境打通**：`aws` CLI v2 安装、`awslocal` 可用、LocalStack Ultimate 30 天试用已激活。
- **S3**：建桶、上传、列表、下载、`mv` 行为验证、标签读写、`rb` 删除与常见报错排坑。
- **IAM**：Policy JSON 结构与 Resource 写法、用户和策略的增挂查命令、Access Key 导出与子用户身份切换测试。

### 7.2 接下来先做的三件“非敲命令”的事

1. **确认报名资格与推荐名额**：每个设区市每个项目原则上最多推荐 2 人，且需经市级选拔或遴选推荐；部分地市材料在 12 月 25 日截止，务必尽快找指导老师或当地人社部门确认自己是否进入推荐名单。
2. **准备真 AWS 训练账号**：优先向学校或集训队申请 AWS 竞赛/培训账号；如果个人注册，先开 MFA 和 Budgets 账单告警，练完立刻清理 NAT Gateway、ALB、EC2、RDS、弹性 IP 等按小时计费的资源。
3. **向学长确认三个细节**：
   - “网络镜像流量拦截”对应的英文原题是不是 **VPC Traffic Mirroring**，还是用 `nc` 做端口/抓包验证？
   - CI/CD 考的是 `CodePipeline + CodeBuild + CodeDeploy` 全链路，还是其中某个单点服务？
   - 手写 Python HTTP 网关有没有规定 URL 路径（如 `/api/...`）和响应 JSON 的字段格式？

### 7.3 下一课预告：DynamoDB

- 只学 3 个新词：`Table`（表）、`Item`（一条记录）、`Partition Key`（分区键/主键，类似学号用来唯一定位一行）。
- 目标：建一张 `Orders` 表，用主键 `orderId` 写入一条订单 JSON，再按 `orderId` 把它查出来。LocalStack 对 DynamoDB 的基础 CRUD 支持相对稳定，适合继续本地练命令。

---

> **说明**：本文是 Day 1–2 的个人学习记录，操作与结论以 2026-12-25 虚拟机实测为准；比赛平台、题型、时长与具体日期以江苏省人社厅 2027-01-10 前公布的技术文件和样题为最终依据。
