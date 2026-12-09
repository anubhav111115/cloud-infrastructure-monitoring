# Puppet Configuration Management Architecture

**Project:** Cloud Infrastructure Automation and Intelligent Server Monitoring System  
**Course:** INT333 Advanced Configuration Management  

## Overview
This directory houses the Puppet declarative configuration code, organized into reusable modules for Apache HTTP Server and MySQL Database Server, along with the master node classification manifest `manifests/site.pp`.

## Structure
```
puppet/
├── manifests/
│   └── site.pp            # Node classification and role assignment
└── modules/
    ├── apache/            # Apache installation, service & homepage management
    │   ├── manifests/
    │   │   └── init.pp
    │   └── files/
    │       └── index.html
    └── mysql/             # MySQL installation & service management
        ├── manifests/
        │   └── init.pp
        └── files/
```

## Puppet Master-Agent Workflow
1. **Certificate Exchange:** Agent sends Certificate Signing Request (CSR) to Master (`puppetserver`).
2. **Master Signing:** Master administrator inspects and signs agent certificate (`puppetserver ca sign --all`).
3. **Catalog Compilation:** Agent requests configuration catalog (`puppet agent -t`).
4. **Idempotent Application:** Agent enforces desired state locally and sends execution report back to Master.

---

## Architectural & Configuration Precedence Design Decisions

### MySQL Private Network Binding (`zz-private-network.cnf`)
In Ubuntu 24.04 (MySQL 8.x), configuration files located under `/etc/mysql/mysql.conf.d/` are included alphabetically via `!includedir`. 
* The default package configuration file is `/etc/mysql/mysql.conf.d/mysqld.cnf` (starts with `m`), which specifies `bind-address = 127.0.0.1`.
* Any configuration starting with a number (e.g., `99-private-network.cnf`) is parsed **before** `m` in standard ASCII sorting (`0-9` comes before `a-z`), causing the default `127.0.0.1` directive to silently override the custom private IP binding.
* To ensure deterministic precedence without modifying package-managed files, our module deploys `/etc/mysql/mysql.conf.d/zz-private-network.cnf` (`zz` evaluates alphabetically after `m`), guaranteeing that `bind-address = 172.31.39.58` takes final effect.
* The module also declaratively removes the obsolete `/etc/mysql/mysql.conf.d/99-private-network.cnf` with `ensure => absent`, maintaining strict idempotency.
