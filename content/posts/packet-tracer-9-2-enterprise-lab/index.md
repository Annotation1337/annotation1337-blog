---
title: "Packet Tracer 9.2 企业级综合实验：从拓扑到全链路打通"
date: 2026-12-24T20:00:00+08:00
slug: "packet-tracer-9-2-enterprise-lab"
summary: "用 Packet Tracer 9.2 搭建双核心冗余、双出口分流与 GRE 分支的企业网络：HSRP、OSPF、eBGP、PAT 与二层安全，附 PT 9.2 能力边界与排障复盘。"
tags: ["Cisco", "Packet Tracer", "网络工程", "实验记录"]
---

> 本文是 Cisco Packet Tracer 9.2 的本地模拟实验记录。配置中的口令（`Cisco@123`、`CISCO123`）仅用于实验环境，勿直接用于真实设备。
>
> **配套源文件**：[点击下载 双核心双出口企业骨干网.pkt](双核心双出口企业骨干网.pkt)（约 107 KB，包含文中全部设备配置，可直接在 Packet Tracer 9.2 中打开）。

## 1 实验目标与架构

一套覆盖二层到出口的完整企业拓扑，最终实现：

1. **双核心冗余**：两台 3650 通过 LACP 互联，VLAN 10/30 以 CORE1 为 HSRP Active，VLAN 20 以 CORE2 为 Active，实现网关分流。
2. **出口分流与备份**：办公/服务器走 R-EDGE1 → ISP-A，财务走 R-EDGE2 → ISP-B；CORE1 上行中断时 HSRP 直接接口跟踪把 VLAN 10/30 切到 CORE2，由 CORE2 自身的主默认路由（`10.0.0.6`）转发出口流量。
3. **安全二层**：Rapid PVST+、BPDU Guard、Port Security、DHCP Snooping、DAI、FIN-GUARD ACL 隔离财务与办公。
4. **分支互联**：R-EDGE1 与 R-BR 之间 GRE Tunnel0，跑 OSPF Area 1，NAT ACL 排除分支网段，全程不 NAT。
5. **出口服务**：PAT overload + 静态 TCP 80 端口映射，把内网 Web 服务器发布到公网。

四条主流量路径：

| 路径 | 走向 |
| --- | --- |
| 办公/服务器 → 外网 | PC → CORE1（VLAN10/30 Active）→ `10.0.0.2` → R-EDGE1 → PAT → ISP-A → ISP-B → PC-EXTERNAL |
| 财务 → 外网 | PC → CORE2（VLAN20 Active）→ `10.0.0.6` → R-EDGE2 → PAT → ISP-B → PC-EXTERNAL |
| 总部 ↔ 分支 | R-EDGE1 ↔ R-BR 的 GRE Tunnel0，OSPF Area 1 学路由，不经过 NAT |
| R-EDGE1 上行中断 | HSRP 跟踪 `Gi1/0/5` 触发 VLAN10/30 Active 切到 CORE2，流量走 R-EDGE2 → ISP-B |

![实验全网逻辑拓扑](topology.svg)

*全网逻辑拓扑：橙色为主用的办公/服务器出口与 HSRP Active 角色，左侧虚线为跨公网的 GRE Tunnel0 分支隧道。*

## 2 设备清单与硬件注意

| 设备 | 型号 | 额外硬件 |
| --- | --- | --- |
| SW-CORE1 / SW-CORE2 | 3650-24PS | 各插 1~2 个 `AC-POWER-SUPPLY` |
| SW-ACC1 / SW-ACC2 / SW-BR | 2960-24TT | 无 |
| R-EDGE1 / R-EDGE2 / R-BR | 4331 ISR | 仅使用前两个 GE 口，无需模块 |
| ISP-A / ISP-B | 4331 ISR | `Gi0/0/2` **必须先插 `GLC-T`**（PT 9.2 FAQ 146） |
| 终端 | PC-PT × 4 / Server-PT × 1 | 无 |

4331 第三个内置 GE 口在没有模块时不会出现，ISP-A 的 `Gi0/0/2` 接 R-BR、ISP-B 的 `Gi0/0/2` 接 PC-EXTERNAL，两处的 GLC-T 漏插会导致接口命令直接报 `% Invalid input detected`。3650 没插电源则整机上不了电。

## 3 物理连线（全部 Copper Straight-Through，共 18 条）

| 本端 | 对端 | 说明 / 网段 |
| --- | --- | --- |
| CORE1 `Gi1/0/1-2` | CORE2 `Gi1/0/1-2` | Po1 LACP 聚合，Trunk |
| CORE1 `Gi1/0/3` | ACC1 `Gi0/1` | Trunk |
| CORE2 `Gi1/0/3` | ACC1 `Gi0/2` | Trunk |
| CORE1 `Gi1/0/4` | ACC2 `Gi0/1` | Trunk |
| CORE2 `Gi1/0/4` | ACC2 `Gi0/2` | Trunk |
| CORE1 `Gi1/0/5` | R-EDGE1 `Gi0/0/0` | `10.0.0.0/30` |
| CORE2 `Gi1/0/5` | R-EDGE2 `Gi0/0/0` | `10.0.0.4/30` |
| ACC1 `Fa0/1` / `Fa0/2` | PC-OFFICE / PC-FINANCE | VLAN 10 / 20 |
| ACC2 `Fa0/1` | SRV-WEB | VLAN 30 |
| R-EDGE1 `Gi0/0/1` | ISP-A `Gi0/0/0` | `200.1.12.0/30` |
| R-EDGE2 `Gi0/0/1` | ISP-B `Gi0/0/0` | `200.1.23.0/30` |
| ISP-A `Gi0/0/1` | ISP-B `Gi0/0/1` | `200.1.100.0/30` |
| ISP-A `Gi0/0/2` | R-BR `Gi0/0/0` | `200.1.14.0/30` |
| ISP-B `Gi0/0/2` | PC-EXTERNAL | `198.51.100.0/24` |
| R-BR `Gi0/0/1` | SW-BR `Gi0/1`（Access VLAN 40） | 直连三层，不做子接口 |
| SW-BR `Fa0/1` | PC-BR | VLAN 40 |

## 4 IP 与网段规划

| 网段 / 地址 | 用途 |
| --- | --- |
| `192.168.10.0/24` | VLAN 10 办公；HSRP VIP `.254`，CORE1 `.252` / CORE2 `.253`；DHCP，主走 ISP-A |
| `192.168.20.0/24` | VLAN 20 财务；HSRP VIP `.254`，CORE1 `.252` / CORE2 `.253`；DHCP，主走 ISP-B |
| `192.168.30.0/24` | VLAN 30 服务器；HSRP VIP `.254`；SRV-WEB `.10` 静态 + HTTP On |
| `192.168.99.0/24` | VLAN 99 管理；CORE1 `.252` / CORE2 `.253`，ACC1 `.11` / ACC2 `.12` |
| `192.168.40.0/24` | 分支 VLAN 40；R-BR `Gi0/0/1` = `.1`，PC-BR = `.10` 静态 |
| `10.0.0.0/30` · `10.0.0.4/30` | 核心 ↔ 边界互联 |
| `10.255.0.1` / `.2` / `1.1.1.1` / `2.2.2.2` / `4.4.4.4` | Loopback，OSPF router-id |
| `10.255.255.0/30` | GRE Tunnel0，R-EDGE1 `.1` ↔ R-BR `.2`，OSPF Area 1 |
| `200.1.12.0/30` · `200.1.23.0/30` · `200.1.100.0/30` · `200.1.14.0/30` | 运营商互联 |
| `198.51.100.0/24` | 公网客户端，PC-EXTERNAL `.10`，网关 `198.51.100.1` |
| `200.1.12.1:80 → 192.168.30.10:80` | 静态端口映射 |

## 5 逐设备配置

### 5.1 SW-CORE1（3650-24PS）

```text
hostname SW-CORE1
no ip domain-lookup
!
vtp mode transparent
vlan 10
 name OFFICE
vlan 20
 name FINANCE
vlan 30
 name SERVER
vlan 99
 name MGMT
vlan 666
 name BLACKHOLE
 exit
!
spanning-tree mode rapid-pvst
spanning-tree vlan 1,10,30,99,666 priority 4096
spanning-tree vlan 20 priority 8192
!
interface range Gi1/0/1 - 2
 description LACP-to-CORE2
 channel-group 1 mode active
!
interface Port-channel 1
 switchport mode trunk
 switchport trunk allowed vlan 10,20,30,99
!
interface range Gi1/0/3 - 4
 description Uplink-to-Access
 switchport mode trunk
 switchport trunk allowed vlan 10,20,30,99
!
interface Gi1/0/5
 description L3-to-R-EDGE1
 no switchport
 ip address 10.0.0.1 255.255.255.252
 ip ospf authentication message-digest
 ip ospf message-digest-key 1 md5 CISCO123
 no shutdown
!
interface Vlan 10
 ip address 192.168.10.252 255.255.255.0
 standby version 2
 standby 10 ip 192.168.10.254
 standby 10 priority 110
 standby 10 preempt
 standby 10 track GigabitEthernet1/0/5
!
interface Vlan 20
 ip address 192.168.20.252 255.255.255.0
 standby version 2
 standby 20 ip 192.168.20.254
 standby 20 priority 105
 standby 20 preempt
 standby 20 track GigabitEthernet1/0/5
!
interface Vlan 30
 ip address 192.168.30.252 255.255.255.0
 standby version 2
 standby 30 ip 192.168.30.254
 standby 30 priority 110
 standby 30 preempt
 standby 30 track GigabitEthernet1/0/5
!
interface Vlan 99
 ip address 192.168.99.252 255.255.255.0
!
interface Loopback 0
 ip address 10.255.0.1 255.255.255.255
!
ip routing
!
ip dhcp relay information trust-all
ip dhcp excluded-address 192.168.10.1 192.168.10.50
ip dhcp excluded-address 192.168.10.251 192.168.10.254
ip dhcp excluded-address 192.168.20.1 192.168.20.50
ip dhcp excluded-address 192.168.20.251 192.168.20.254
ip dhcp excluded-address 192.168.30.1 192.168.30.20
ip dhcp excluded-address 192.168.30.251 192.168.30.254
ip dhcp pool VLAN10
 network 192.168.10.0 255.255.255.0
 default-router 192.168.10.254
 dns-server 8.8.8.8
ip dhcp pool VLAN20
 network 192.168.20.0 255.255.255.0
 default-router 192.168.20.254
 dns-server 8.8.8.8
ip dhcp pool VLAN30
 network 192.168.30.0 255.255.255.0
 default-router 192.168.30.254
 dns-server 8.8.8.8
!
ip access-list extended FIN-GUARD
 deny ip 192.168.20.0 0.0.0.255 192.168.10.0 0.0.0.255
 permit ip any any
 exit
interface Vlan 20
 ip access-group FIN-GUARD in
!
ip route 0.0.0.0 0.0.0.0 10.0.0.2
ip route 0.0.0.0 0.0.0.0 10.0.0.6 200
!
router ospf 1
 router-id 10.255.0.1
 passive-interface default
 no passive-interface Gi1/0/5
 network 10.0.0.0 0.0.0.3 area 0
 network 10.255.0.1 0.0.0.0 area 0
 network 192.168.10.0 0.0.0.255 area 0
 network 192.168.20.0 0.0.0.255 area 0
 network 192.168.30.0 0.0.0.255 area 0
 network 192.168.99.0 0.0.0.255 area 0
!
ip access-list standard MGMT-ALLOW
 permit 192.168.99.0 0.0.0.255
 permit 192.168.10.0 0.0.0.255
 exit
username admin privilege 15 secret Cisco@123
ip domain-name lab.local
crypto key generate rsa general-keys modulus 1024
ip ssh version 2
line vty 0 4
 login local
 transport input ssh
 access-class MGMT-ALLOW in
line console 0
 password Cisco@123
 login
service password-encryption
end
write memory
```

`ip dhcp relay information trust-all`、`.251~.254` 排除段和 `no ip dhcp snooping information option` 是 DHCP 能正常下发的关键，见第 8 节复盘。

### 5.2 SW-CORE2（3650-24PS）

```text
hostname SW-CORE2
no ip domain-lookup
!
vtp mode transparent
vlan 10
 name OFFICE
vlan 20
 name FINANCE
vlan 30
 name SERVER
vlan 99
 name MGMT
vlan 666
 name BLACKHOLE
 exit
!
spanning-tree mode rapid-pvst
spanning-tree vlan 1,10,30,99,666 priority 8192
spanning-tree vlan 20 priority 4096
!
interface range Gi1/0/1 - 2
 description LACP-to-CORE1
 channel-group 1 mode active
!
interface Port-channel 1
 switchport mode trunk
 switchport trunk allowed vlan 10,20,30,99
!
interface range Gi1/0/3 - 4
 description Uplink-to-Access
 switchport mode trunk
 switchport trunk allowed vlan 10,20,30,99
!
interface Gi1/0/5
 description L3-to-R-EDGE2
 no switchport
 ip address 10.0.0.5 255.255.255.252
 ip ospf authentication message-digest
 ip ospf message-digest-key 1 md5 CISCO123
 no shutdown
!
interface Vlan 10
 ip address 192.168.10.253 255.255.255.0
 standby version 2
 standby 10 ip 192.168.10.254
 standby 10 priority 105
 standby 10 preempt
 standby 10 track GigabitEthernet1/0/5
!
interface Vlan 20
 ip address 192.168.20.253 255.255.255.0
 standby version 2
 standby 20 ip 192.168.20.254
 standby 20 priority 110
 standby 20 preempt
 standby 20 track GigabitEthernet1/0/5
!
interface Vlan 30
 ip address 192.168.30.253 255.255.255.0
 standby version 2
 standby 30 ip 192.168.30.254
 standby 30 priority 105
 standby 30 preempt
 standby 30 track GigabitEthernet1/0/5
!
interface Vlan 99
 ip address 192.168.99.253 255.255.255.0
!
interface Loopback 0
 ip address 10.255.0.2 255.255.255.255
!
ip routing
!
ip route 0.0.0.0 0.0.0.0 10.0.0.6
ip route 0.0.0.0 0.0.0.0 10.0.0.2 200
!
router ospf 1
 router-id 10.255.0.2
 passive-interface default
 no passive-interface Gi1/0/5
 network 10.0.0.4 0.0.0.3 area 0
 network 10.255.0.2 0.0.0.0 area 0
 network 192.168.10.0 0.0.0.255 area 0
 network 192.168.20.0 0.0.0.255 area 0
 network 192.168.30.0 0.0.0.255 area 0
 network 192.168.99.0 0.0.0.255 area 0
!
ip access-list standard MGMT-ALLOW
 permit 192.168.99.0 0.0.0.255
 permit 192.168.10.0 0.0.0.255
 exit
username admin privilege 15 secret Cisco@123
ip domain-name lab.local
crypto key generate rsa general-keys modulus 1024
ip ssh version 2
line vty 0 4
 login local
 transport input ssh
 access-class MGMT-ALLOW in
line console 0
 password Cisco@123
 login
service password-encryption
end
write memory
```

> **关于配置里 AD 200 的“备份默认路由”（数据自洽，但实际不生效）**：CORE1 写了 `ip route 0.0.0.0 0.0.0.0 10.0.0.6 200`，CORE2 写了 `ip route 0.0.0.0 0.0.0.0 10.0.0.2 200`。但两台核心之间只有二层 Po1 trunk（无 SVI 三层互联、无 OSPF 邻接），这两个指向对端路由器直连网段的下一跳互相不可达，因此这两条浮动静态路由永远不会进入路由表。出口切换真正依靠的是 **HSRP 把虚拟网关整体挪到另一台核心**，再走路由表里本就存在的主默认路由（CORE2 上 AD 1 的 `10.0.0.6`），而不是这两条 AD 200 路由。

### 5.3 SW-ACC1（2960-24TT）

```text
hostname SW-ACC1
no ip domain-lookup
vlan 10
 name OFFICE
vlan 20
 name FINANCE
vlan 99
 name MGMT
vlan 666
 name BLACKHOLE
 exit
!
spanning-tree mode rapid-pvst
!
interface Gi0/1
 description Uplink-to-CORE1
 switchport mode trunk
 switchport trunk allowed vlan 10,20,30,99
 ip dhcp snooping trust
 ip arp inspection trust
!
interface Gi0/2
 description Uplink-to-CORE2
 switchport mode trunk
 switchport trunk allowed vlan 10,20,30,99
 ip dhcp snooping trust
 ip arp inspection trust
!
interface Fa0/1
 description PC-OFFICE
 switchport mode access
 switchport access vlan 10
 spanning-tree portfast
 spanning-tree bpduguard enable
 switchport port-security
 switchport port-security maximum 2
 switchport port-security violation restrict
!
interface Fa0/2
 description PC-FINANCE
 switchport mode access
 switchport access vlan 20
 spanning-tree portfast
 spanning-tree bpduguard enable
 switchport port-security
 switchport port-security maximum 2
 switchport port-security violation restrict
!
ip dhcp snooping
ip dhcp snooping vlan 10,20
no ip dhcp snooping information option
ip arp inspection vlan 10,20
!
interface Vlan 99
 ip address 192.168.99.11 255.255.255.0
 no shutdown
ip default-gateway 192.168.99.252
!
username admin privilege 15 secret Cisco@123
ip domain-name lab.local
crypto key generate rsa general-keys modulus 1024
ip ssh version 2
line vty 0 4
 login local
 transport input ssh
end
write memory
```

### 5.4 SW-ACC2（2960-24TT）

```text
hostname SW-ACC2
no ip domain-lookup
vlan 10
 name OFFICE
vlan 20
 name FINANCE
vlan 30
 name SERVER
vlan 99
 name MGMT
vlan 666
 name BLACKHOLE
 exit
!
spanning-tree mode rapid-pvst
!
interface Gi0/1
 description Uplink-to-CORE1
 switchport mode trunk
 switchport trunk allowed vlan 10,20,30,99
 ip dhcp snooping trust
 ip arp inspection trust
!
interface Gi0/2
 description Uplink-to-CORE2
 switchport mode trunk
 switchport trunk allowed vlan 10,20,30,99
 ip dhcp snooping trust
 ip arp inspection trust
!
interface Fa0/1
 description SRV-WEB-STATIC-IP
 switchport mode access
 switchport access vlan 30
 spanning-tree portfast
 ip dhcp snooping trust
 ip arp inspection trust
!
ip dhcp snooping
ip dhcp snooping vlan 30
no ip dhcp snooping information option
ip arp inspection vlan 30
!
interface Vlan 99
 ip address 192.168.99.12 255.255.255.0
 no shutdown
ip default-gateway 192.168.99.252
!
username admin privilege 15 secret Cisco@123
ip domain-name lab.local
crypto key generate rsa general-keys modulus 1024
ip ssh version 2
line vty 0 4
 login local
 transport input ssh
end
write memory
```

### 5.5 R-EDGE1（4331 ISR）

```text
hostname R-EDGE1
no ip domain-lookup
!
interface Loopback 0
 ip address 1.1.1.1 255.255.255.255
!
interface Gi0/0/0
 description To-SW-CORE1
 ip address 10.0.0.2 255.255.255.252
 ip nat inside
 ip ospf authentication message-digest
 ip ospf message-digest-key 1 md5 CISCO123
 no shutdown
!
interface Gi0/0/1
 description To-ISP-A
 ip address 200.1.12.1 255.255.255.252
 ip nat outside
 no shutdown
!
ip route 200.1.14.2 255.255.255.255 200.1.12.2
!
interface Tunnel 0
 ip address 10.255.255.1 255.255.255.252
 tunnel source GigabitEthernet0/0/1
 tunnel destination 200.1.14.2
 tunnel mode gre ip
 no shutdown
!
router ospf 1
 router-id 1.1.1.1
 network 1.1.1.1 0.0.0.0 area 0
 network 10.0.0.0 0.0.0.3 area 0
 network 10.255.255.0 0.0.0.3 area 1
!
ip access-list standard NAT-POOL
 deny 192.168.40.0 0.0.0.255
 permit 192.168.0.0 0.0.255.255
ip nat inside source list NAT-POOL interface Gi0/0/1 overload
ip nat inside source static tcp 192.168.30.10 80 200.1.12.1 80
!
router bgp 65000
 bgp router-id 1.1.1.1
 neighbor 200.1.12.2 remote-as 65010
 network 192.168.10.0 mask 255.255.255.0
 network 192.168.20.0 mask 255.255.255.0
 network 192.168.30.0 mask 255.255.255.0
 network 192.168.99.0 mask 255.255.255.0
 network 200.1.12.0 mask 255.255.255.252
!
username admin privilege 15 secret Cisco@123
ip domain-name lab.local
crypto key generate rsa general-keys modulus 1024
ip ssh version 2
line vty 0 4
 login local
 transport input ssh
end
write memory
```

`ip route 200.1.14.2 255.255.255.255 200.1.12.2` 不能删：隧道目的地址必须通过物理口可达，否则 OSPF over Tunnel 建立后会出现递归路由，Tunnel0 反复 up/down。

### 5.6 R-EDGE2（4331 ISR）

```text
hostname R-EDGE2
no ip domain-lookup
!
interface Loopback 0
 ip address 2.2.2.2 255.255.255.255
!
interface Gi0/0/0
 description To-SW-CORE2
 ip address 10.0.0.6 255.255.255.252
 ip nat inside
 ip ospf authentication message-digest
 ip ospf message-digest-key 1 md5 CISCO123
 no shutdown
!
interface Gi0/0/1
 description To-ISP-B
 ip address 200.1.23.1 255.255.255.252
 ip nat outside
 no shutdown
!
router ospf 1
 router-id 2.2.2.2
 network 2.2.2.2 0.0.0.0 area 0
 network 10.0.0.4 0.0.0.3 area 0
!
ip access-list standard NAT-BACKUP
 deny 192.168.40.0 0.0.0.255
 permit 192.168.0.0 0.0.255.255
ip nat inside source list NAT-BACKUP interface Gi0/0/1 overload
!
router bgp 65000
 bgp router-id 2.2.2.2
 neighbor 200.1.23.2 remote-as 65020
 network 192.168.10.0 mask 255.255.255.0
 network 192.168.20.0 mask 255.255.255.0
 network 192.168.30.0 mask 255.255.255.0
 network 192.168.99.0 mask 255.255.255.0
 network 200.1.23.0 mask 255.255.255.252
!
username admin privilege 15 secret Cisco@123
ip domain-name lab.local
crypto key generate rsa general-keys modulus 1024
ip ssh version 2
line vty 0 4
 login local
 transport input ssh
end
write memory
```

### 5.7 ISP-A（4331 ISR，AS 65010）

```text
hostname ISP-A
no ip domain-lookup
!
interface Gi0/0/0
 description To-R-EDGE1
 ip address 200.1.12.2 255.255.255.252
 no shutdown
!
interface Gi0/0/1
 description To-ISP-B
 ip address 200.1.100.1 255.255.255.252
 no shutdown
!
interface Gi0/0/2
 description To-R-BR
 ip address 200.1.14.1 255.255.255.252
 no shutdown
!
router bgp 65010
 bgp router-id 10.10.10.10
 neighbor 200.1.12.1 remote-as 65000
 neighbor 200.1.100.2 remote-as 65020
 network 200.1.12.0 mask 255.255.255.252
 network 200.1.14.0 mask 255.255.255.252
 network 200.1.100.0 mask 255.255.255.252
end
write memory
```

### 5.8 ISP-B（4331 ISR，AS 65020）

```text
hostname ISP-B
no ip domain-lookup
!
interface Gi0/0/0
 description To-R-EDGE2
 ip address 200.1.23.2 255.255.255.252
 no shutdown
!
interface Gi0/0/1
 description To-ISP-A
 ip address 200.1.100.2 255.255.255.252
 no shutdown
!
interface Gi0/0/2
 description To-PC-EXTERNAL
 ip address 198.51.100.1 255.255.255.0
 no shutdown
!
router bgp 65020
 bgp router-id 20.20.20.20
 neighbor 200.1.23.1 remote-as 65000
 neighbor 200.1.100.1 remote-as 65010
 network 198.51.100.0 mask 255.255.255.0
 network 200.1.23.0 mask 255.255.255.252
end
write memory
```

### 5.9 R-BR（4331 ISR，分支）

```text
hostname R-BR
no ip domain-lookup
!
interface Loopback 0
 ip address 4.4.4.4 255.255.255.255
!
interface Gi0/0/0
 description To-ISP-A
 ip address 200.1.14.2 255.255.255.252
 no shutdown
!
interface Gi0/0/1
 description To-SW-BR-VLAN40
 ip address 192.168.40.1 255.255.255.0
 no shutdown
!
interface Tunnel 0
 ip address 10.255.255.2 255.255.255.252
 tunnel source GigabitEthernet0/0/0
 tunnel destination 200.1.12.1
 tunnel mode gre ip
 no shutdown
!
ip route 0.0.0.0 0.0.0.0 200.1.14.1
!
router ospf 1
 router-id 4.4.4.4
 network 10.255.255.0 0.0.0.3 area 1
 network 192.168.40.0 0.0.0.255 area 1
end
write memory
```

分支只有一个 VLAN，因此 R-BR `Gi0/0/1` 直接配三层地址，不做单臂子接口。

### 5.10 SW-BR（2960-24TT）

```text
hostname SW-BR
no ip domain-lookup
vlan 40
 name BRANCH
 exit
!
interface Fa0/1
 switchport mode access
 switchport access vlan 40
 spanning-tree portfast
!
interface Gi0/1
 description To-R-BR-Gi0/0/1
 switchport mode access
 switchport access vlan 40
end
write memory
```

### 5.11 终端设置

| 终端 | IP / 掩码 | 默认网关 | 方式 |
| --- | --- | --- | --- |
| PC-OFFICE | DHCP | DHCP 下发（`192.168.10.254`） | Desktop → IP Configuration → DHCP |
| PC-FINANCE | DHCP | DHCP 下发（`192.168.20.254`） | 同上 |
| SRV-WEB | `192.168.30.10` / `255.255.255.0` | `192.168.30.254` | 静态，Services → HTTP On |
| PC-BR | `192.168.40.10` / `255.255.255.0` | `192.168.40.1` | 静态 |
| PC-EXTERNAL | `198.51.100.10` / `255.255.255.0` | `198.51.100.1` | 静态 |

## 6 验收结果（实机输出摘录）

HSRP 网关分流：

```text
SW-CORE1#show standby brief
Interface   Grp  Pri P State    Active          Standby         Virtual IP
Vl10        10   110 P Active   local           192.168.10.253  192.168.10.254
Vl20        20   105 P Standby  192.168.20.253  local           192.168.20.254
Vl30        30   110 P Active   local           192.168.30.253  192.168.30.254

SW-CORE2#show standby brief
Interface   Grp  Pri P State    Active          Standby         Virtual IP
Vl10        10   105 P Standby  192.168.10.252  local           192.168.10.254
Vl20        20   110 P Active   local           192.168.20.252  192.168.20.254
Vl30        30   105 P Standby  192.168.30.252  local           192.168.30.254
```

分支路由经 GRE 注入核心：

```text
SW-CORE1#show ip route 192.168.40.0
Routing entry for 192.168.40.0/24
Known via "ospf 1", distance 110, metric 1002, type intra area
* 10.0.0.2, from 1.1.1.1, via GigabitEthernet1/0/5
```

注：上面的 `type intra area` 是 PT 9.2 的原样显示；在真实 IOS 上，这类跨 area 由 ABR 注入的路由通常显示为 `O IA`（inter area），不要把这处 PT 显示当作真机格式教材。

eBGP 与 NAT：

```text
R-EDGE1#show ip bgp summary
Neighbor        V    AS MsgRcvd MsgSent   TblVer  InQ OutQ Up/Down  State/PfxRcd
200.1.12.2      4 65010      51      41        11    0    0 00:39:08        4

R-EDGE1#show ip nat translations
Pro  Inside global     Inside local       Outside local      Outside global
icmp 200.1.12.1:31     192.168.10.51:31   198.51.100.10:31   198.51.100.10:31
tcp  200.1.12.1:80     192.168.30.10:80   ---                ---
```

`show ip nat translations` 中始终没有 `192.168.40.x` 条目，说明分支流量绕开了 NAT。

端到端 ping（PC-OFFICE `192.168.10.51`）。注意区分**稳态基线**与**故障注入期**的输出，两者路径和 TTL 不同：

```text
# 稳态基线（未 shutdown 任何接口）
ping 192.168.30.10    → 4/4 通（TTL=127，本核心 VLAN10 → VLAN30 一跳）
ping 192.168.40.10    → 4/4 通（TTL=125，CORE1 → R-EDGE1 → R-BR 共 3 跳，GRE + OSPF Area 1 生效）

# 故障注入期：执行 shutdown SW-CORE1 Gi1/0/5 之后（非稳态基线）
ping 192.168.30.10    → 3/4 通（TTL=127，HSRP 收敛期首包丢）
ping 198.51.100.10    → 4/4 通（TTL=125，切到 CORE2 → R-EDGE2 → ISP-B 共 3 跳，PAT 生效）
```

补充说明：稳态下 PC-OFFICE → PC-EXTERNAL 走 CORE1 → R-EDGE1 → ISP-A → ISP-B 共 4 个三层跳，TTL 应为 `128 - 4 = 124`；上面的 `TTL=125` 是切换后少一跳（CORE2 → R-EDGE2 → ISP-B）的实测值，不能当成稳态基线。稳态去外网的 4/4 通和 PAT 生效，以上面 `show ip nat translations` 中的 `icmp 200.1.12.1:31 ↔ 192.168.10.51:31` 条目为证。

![HSRP 切换前后路径与 TTL 对比](hsrp-failover.svg)

*PC-OFFICE → PC-EXTERNAL 在稳态与故障注入期的路径差异：少经过一跳核心路由转发，TTL 从 124 变为 125。*

## 7 Packet Tracer 9.2 的能力边界

依据 PT 9.2 本机帮助文档（`help/default/`）与各型号命令参考（4331 `16.6.4`、3650 `16.3.2`、2960 `15.0(2)SE4`），原版实验脚本里有若干在 PT 9.2 中根本无法执行的命令，必须换设计：

| 原写法 | PT 9.2 实际情况 | 替代方案 |
| --- | --- | --- |
| iBGP（`neighbor ... update-source Loopback 0`、`next-hop-self`） | `%Cisco Packet Tracer does not support internal BGP in this version` | 纯 eBGP + HSRP 直接接口跟踪实现出口切换 |
| `route-map`、`set local-preference`、`set as-path prepend`、PBR | 4331 不支持 | HSRP 网关分流 + 直接接口跟踪（切换 Active 网关即切换出口） |
| `ip address ... secondary` | 不支持 | 每个物理口单主地址 |
| `ip nat inside source static ... extendable` | 不支持 `extendable` | 去掉关键字 |
| `Gi0/0/1.40` + `encapsulation dot1Q 40` | 4331 无子接口与 dot1Q 封装 | SW-BR `Gi0/1` 改 Access VLAN 40，R-BR 直接配三层 |
| `tunnel source A.B.C.D`、Tunnel 口 `description` | `tunnel source` 只接受接口名；Tunnel 无 `description` | 改为 `tunnel source GigabitEthernet0/0/1` |
| Tunnel 口 `ip ospf message-digest-key` | 不支持 | Area 1 不启用认证，Area 0 仍在物理口做 MD5 |
| `ip ssh version 2` 直接执行 | 无 RSA 密钥时报错 | 先 `crypto key generate rsa general-keys modulus 1024` |
| VLAN 配置块末尾只写 `!` | PT 中 `!` 不会退出子配置模式 | 显式 `exit` 后再敲全局命令 |

另外两个型号细节：4331 第三个 GE 口需要插 `GLC-T` 才出现；核心 3650 在画布上的型号标签可能显示 `3560`，但端口是 `Gi1/0/x`、命令树对应 3650，以端口与命令行为准。

## 8 实机排障复盘

这一轮搭下来，真正卡住的不是路由协议，而是四个很朴素的坑。

**1. DHCP Snooping Option 82 与本地 DHCP 池冲突。** PC-OFFICE 拿不到地址，`show ip dhcp snooping binding` 恒为 0。ACC1 开启 Snooping 后默认插入 Option 82，而 CORE1 作为本地 DHCP 服务器不接受 `giaddr=0.0.0.0` 的带 Option 82 请求；同时排除段没覆盖 `.251~.254`，有把 SVI/HSRP 地址分出去的风险。修法是三处联动：ACC1/ACC2 `no ip dhcp snooping information option`，CORE1 `ip dhcp relay information trust-all`，并把 `.251~.254` 加入排除段。实测中在 ACC1 上临时 `no ip dhcp snooping` 后 DHCP 立即恢复；若想保留 Snooping + DAI 的安全特性，必须把前面三条补齐再重新开启。

**2. R-BR 下面二层完全没回帧。** 从 PC-OFFICE 逐跳 ping，`10.0.0.2`、`10.255.255.1`、`10.255.255.2`、`192.168.40.1` 全通，只有 `192.168.40.10` 超时。R-BR 上 `show interfaces Gi0/0/1` 显示 `0 packets input`、`153 packets output`，即 ARP 请求全发出去、一个回帧都没收到。根因是 SW-BR 还是空配置，VLAN 40 不存在。补上 VLAN 40 并把 `Fa0/1`、`Gi0/1` 划入后，当时 SW-BR 的 `show mac-address-table` 里也只有一条 `40 00e0.f9d9.3402 DYNAMIC Gig0/1`（R-BR 的 MAC），PC-BR 的 MAC 并未出现；之后补齐 PC-BR 的默认网关，`ping 192.168.40.10` 才 4/4 通（TTL=125）。

**3. 终端默认网关问题（1 次实锤，2 次推断）。** 已贴出的 `ipconfig` 实锤了 PC-BR 的静态 IP 和掩码填对、但 Default Gateway 停留在 `0.0.0.0`；SRV-WEB、PC-EXTERNAL 当时只留了"ok 通了"的结果、没贴改之前的 `ipconfig`，因此后两台属于高度可信的同类推断，不算逐一验证过的事实。这类故障的表现极具迷惑性：同网段 ping 网关全通（不需要网关），跨网段全断。CORE1 ping 得通 `192.168.30.10` 却不能证明 SRV-WEB 网关正确，就是这个道理。每次遇到"同网段通、跨网段不通"，先看 `ipconfig` 的网关行。

**4. HSRP 切换后分支不可达属预期。** 实测 `shutdown SW-CORE1 Gi1/0/5`：PC-OFFICE → SRV-WEB 首包丢后 3/4 通（TTL=127），→ PC-EXTERNAL 4/4 通（TTL=125），→ `192.168.40.1` 返回 `Reply from 10.0.0.6: Destination host unreachable`。原因是 CORE2 没有到分支的路由，且只有 R-EDGE1 建了到 R-BR 的 GRE 隧道。要让分支也扛住单核心/单出口故障，需要在 R-EDGE2 上再建一条 GRE Tunnel 到 R-BR，并在 R-BR 补第二条隧道与回程路由。

排障时最有效的方法是**逐跳 ping 加看接口计数器**：`10.0.0.2` → `10.255.255.1` → `10.255.255.2` → `192.168.40.1` → `192.168.40.10`，哪个地址开始不通，故障就锁在哪一段。`0 packets input` 这种计数器比反复猜配置有用得多。

## 9 故障注入挑战

- **出口切换**：`shutdown R-EDGE1 Gi0/0/0`，CORE1 的 `Gi1/0/5` 随之 down，`standby X track` 使 VLAN10/30 优先级 110 → 100（低于 CORE2 的 105），Active 切到 CORE2，PC-OFFICE 到外网恢复，路径改走 ISP-B。
- **核心上行中断**：`shutdown SW-CORE1 Gi1/0/5`，观察 HSRP 接管与 `show spanning-tree vlan 10` 根桥切换；`no shutdown` 恢复。
- **DAI 防 ARP 欺骗**：把 PC-FINANCE 改成静态 `192.168.20.99` 后 ping 网关，应不通且 SW-ACC1 上 `show ip arp inspection statistics` 的 Dropped 计数上涨；改回 DHCP 恢复。
