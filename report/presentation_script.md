# Final Presentation Speaking Script (5–7 Minutes)

**Course Code:** INT333 — Advanced Configuration Management  
**Project Title:** Cloud Infrastructure Automation and Intelligent Server Monitoring System  
**Presentation Target:** Academic Faculty Review Board, Project Evaluators, and Viva Examiners  
**Estimated Delivery Time:** 5 Minutes 45 Seconds to 6 Minutes 30 Seconds  

---

## Script Overview & Delivery Guidelines
* **Tone:** Professional, clear, confident, and academically rigorous.
* **Pacing:** Moderate (~130–140 words per minute). Pause briefly after slide transitions.
* **Emphasis:** Emphasize keywords like *Idempotency*, *Declarative Convergence*, *Configuration Drift*, *mTLS*, *Dual-State Engine*, and *Lexicographical Precedence*.
* **Honesty:** When discussing Slide 10, clearly articulate that the `SWAP CRITICAL` observation is an expected AWS EC2 AMI artifact, demonstrating deep systems knowledge.

---

## Slide 1: Title & Academic Identity
**Target Timing:** `0:00 – 0:35` (35 seconds)

> "Good morning, respected examiners, faculty members, and fellow students. 
> 
> My name is **[Your Name]**, registration number **[Your Registration Number]**, and today I am proud to present my capstone project for **INT333: Advanced Configuration Management**, titled:
> 
> **'Cloud Infrastructure Automation and Intelligent Server Monitoring System: A Two-Tier Autonomous Architecture with Puppet 9 and Nagios Core 4.5.9 on AWS EC2.'**
> 
> Under the supervision of **[Supervisor Name]**, this project demonstrates how modern DevOps practices can combine declarative configuration enforcement with real-time synthetic monitoring to achieve an autonomous, self-healing cloud infrastructure."

*Transition:*  
> *"To understand why this architecture is necessary, let us examine the core operational challenges facing modern cloud engineering."*

---

## Slide 2: Problem Statement & Objectives
**Target Timing:** `0:35 – 1:15` (40 seconds)

> "In enterprise cloud operations, two pervasive issues compromise system availability: **configuration drift** and **silent service failures**. 
> 
> Configuration drift occurs when engineers make emergency manual changes directly on production servers over SSH without updating documentation or code. Over time, servers diverge from their intended baselines. Moreover, traditional imperative shell scripts are inherently brittle—they specify *how* to run commands rather than *what* the end state should be, often corrupting systems when re-executed.
> 
> Furthermore, when critical daemons like web or database servers crash due to out-of-memory errors, they fail silently unless active monitoring probes them from outside.
> 
> To solve these challenges, our project set out to achieve five core objectives:
> 1. Enforce declarative state convergence using a **Puppet 9** Master-Agent architecture.
> 2. Implement continuous synthetic observability using **Nagios Core 4.5.9**.
> 3. Create an automated self-healing loop that detects service crashes and remediates them without human intervention.
> 4. Secure the database tier strictly within a private Virtual Private Cloud network.
> 5. And finally, mathematically verify the **idempotency** of our infrastructure."

*Transition:*  
> *"To achieve these goals, we selected an enterprise-grade technology stack deployed on AWS."*

---

## Slide 3: Technologies Used
**Target Timing:** `1:15 – 1:55` (40 seconds)

> "Turning to our technology stack:
> 
> At the cloud compute layer, we provisioned two **Amazon EC2** instances running Canonical **Ubuntu 24.04 LTS**.
> 
> For configuration management, we deployed **Puppet Server 9.0.24.1** running on OpenJDK 21, coupled with **Puppet Agent 9**. We specifically chose Puppet over push-based alternatives like Ansible because Puppet operates an autonomous, agent-based pull model. The agent periodically queries the master and pulls its catalog, enabling the system to self-heal even without external push connectivity.
> 
> For observability, we compiled **Nagios Core 4.5.9** and **Nagios Plugins 2.4.12** from source. Rather than passively parsing local log files, Nagios performs active synthetic probing across the network, validating true socket responsiveness.
> 
> Our managed application stack consists of **Apache 2.4** serving our project landing portal and **MySQL 8.0** hosting database services."

*Transition:*  
> *"Now, let us examine the two-tier network architecture that interconnects these technologies."*

---

## Slide 4: AWS Two-EC2 Architecture
**Target Timing:** `1:55 – 2:40` (45 seconds)

> "As illustrated in this architecture diagram, our infrastructure is decoupled into two distinct tiers within a single AWS Virtual Private Cloud with subnet `172.31.0.0/16`:
> 
> 1. **The Management Node**, hostnamed **`puppet`**, resides at private IP `172.31.12.154`. It serves as the centralized control plane, hosting Puppet Server, the internal Certificate Authority, Nagios Core, and the Nagios Web Interface.
> 2. **The Application Node**, hostnamed **`appserver`**, resides at private IP `172.31.39.58`. It hosts our active workloads: the Puppet Agent daemon, Apache HTTP Server on port 80, and MySQL Database Server on port 3306.
> 
> Security is enforced through strict defense-in-depth:
> - Public internet ingress is strictly limited to administrative SSH access via RSA 4096-bit private keys, and port 80 for the Nagios Web GUI.
> - Internally, Puppet catalogs synchronize over **TCP port 8140** protected by mutual TLS.
> - Crucially, MySQL port 3306 is completely shielded from public internet access by AWS Security Groups and is accessible solely via the Management node's private IP."

*Transition:*  
> *"Next, let us look at how Puppet securely compiles and applies configuration states."*

---

## Slide 5: Puppet Server-Agent Architecture
**Target Timing:** `2:40 – 3:20` (40 seconds)

> "The Puppet lifecycle operates as a secure, five-stage state machine:
> 
> First, **Facter** discovers system facts on the application server—such as IP addresses, operating system version, and available memory.
> 
> Second, the agent initiates an encrypted handshake over **TCP port 8140** using **mutual TLS (mTLS)**. During initial setup, the agent submits a Certificate Signing Request, which was signed by the Puppet Certificate Authority on the master. This guarantees that rogue machines cannot request configurations.
> 
> Third, the Puppet Server reads our node classifications in `site.pp` and compiles a **Catalog**—a mathematical Directed Acyclic Graph containing all resources and dependencies.
> 
> Fourth, the agent receives this catalog, compares each declared resource against the actual local system state using native Linux providers, and executes only the delta modifications required to reach compliance.
> 
> Finally, the agent sends back an encrypted audit report detailing its execution. On our Management server, we also optimized the Java Virtual Machine heap in `/etc/default/puppetserver` to one gigabyte, ensuring stable execution within AWS resource limits."

*Transition:*  
> *"Let us now explore our custom Puppet manifests, where we solved a real-world configuration precedence challenge."*

---

## Slide 6: Puppet-Managed Apache & MySQL
**Target Timing:** `3:20 – 4:05` (45 seconds)

> "We authored two custom Puppet modules:
> 
> The **`apache` module** declaratively manages the `apache2` package, ensures the service is enabled and running, and synchronizes the website `index.html` file with explicit notification triggers to reload the daemon if the file changes.
> 
> The **`mysql` module** presented a critical engineering problem:
> Default Ubuntu MySQL packages include configuration files from `/etc/mysql/mysql.conf.d/` in strict ASCII alphabetical order. The vendor configuration file, `mysqld.cnf`, binds MySQL to `127.0.0.1`. When we initially deployed an override file named `99-private-network.cnf`, numbers preceded letters in the include chain, allowing `mysqld.cnf` to override our private IP setting!
> 
> To resolve this with guaranteed idempotency:
> 1. We added a file resource ensuring `99-private-network.cnf` is explicitly absent.
> 2. We deployed `/etc/mysql/mysql.conf.d/zz-private-network.cnf`. Because the letters `zz` sort alphabetically *after* `mysqld.cnf`, MySQL parses our directive last, successfully binding the database to internal IP `172.31.39.58:3306`.
> 3. We attached a `notify => Service['mysql']` metaparameter to ensure the daemon automatically restarts whenever this configuration updates."

*Transition:*  
> *"Having automated the application stack, let us examine how Nagios monitors its health in real-time."*

---

## Slide 7: Nagios Core Monitoring Architecture
**Target Timing:** `4:05 – 4:45` (40 seconds)

> "On the Management node, we compiled Nagios Core 4.5.9 from source. In our custom object configuration files, `appserver.cfg` and `appserver_services.cfg`, we defined three vital active checks:
> 1. **PING:** Measuring round-trip time and packet loss to ensure network connectivity.
> 2. **HTTP Web Server:** Using `check_http` on port 80 to verify HTTP 200 OK responses.
> 3. **MySQL TCP Port 3306:** Using `check_tcp` to verify database socket responsiveness without needing database credentials, adhering to the principle of least privilege.
> 
> A crucial feature of Nagios is its **dual-state machine**, which prevents false alarms:
> When a service check first fails, it enters a **`SOFT CRITICAL`** state. Nagios silently rechecks the service once every minute. Only if the failure persists across three consecutive attempts does Nagios transition the service to a **`HARD CRITICAL`** state and trigger notifications. This guarantees that transient network blips do not cause alert fatigue."

*Transition:*  
> *"In Stage 9.2, we validated this entire architecture through controlled failure injection."*

---

## Slide 8: Apache & MySQL Failure Detection
**Target Timing:** `4:45 – 5:25` (40 seconds)

> "To empirically test failure detection, we executed controlled service terminations on the application server:
> 
> First, we halted Apache using `systemctl stop apache2`. Port 80 immediately closed. When we executed `check_http` from the Management node, the plugin returned **Exit Code 2 (CRITICAL)** with 'Connection refused'. Over three polling cycles, Nagios transitioned the service from OK, through SOFT CRITICAL, to HARD CRITICAL.
> 
> Second, we halted MySQL using `systemctl stop mysql`. Socket `172.31.39.58:3306` closed. The `check_tcp` plugin immediately detected connection refusal on port 3306 with exit code 2, and Nagios accurately registered a persistent HARD CRITICAL state.
> 
> Both failure scenarios confirmed that Nagios Core reliably detects service outages across the AWS private network in real time."

*Transition:*  
> *"Now, let us examine how Puppet automatically recovered these services, restoring full health."*

---

## Slide 9: Puppet Automated Recovery & Testing Results
**Target Timing:** `5:25 – 6:10` (45 seconds)

> "With both services down, we triggered the Puppet Agent. 
> 
> Puppet inspected the system, detected configuration drift, and brought both services back to compliance:
> - For Apache, Puppet reported: `ensure changed 'stopped' to 'running'` in **0.98 seconds**.
> - For MySQL, Puppet reported: `ensure changed 'stopped' to 'running'` in **1.42 seconds**.
> 
> Immediately following Puppet's run, forced Nagios checks confirmed that Apache returned to `HTTP/1.1 200 OK` with a response time of 3 milliseconds, and MySQL TCP port 3306 returned to `TCP OK` with a response time of 1 millisecond.
> 
> Finally, we mathematically validated **idempotency**—defined as $f(f(x)) = f(x)$. Running `puppet agent -t --noop` compiled the complete catalog in **0.45 seconds** and reported **zero changes, zero failures, and zero corrective actions**, proving absolute steady-state stability."

*Transition:*  
> *"Let us conclude by reviewing our achievements, cloud observations, and future scope."*

---

## Slide 10: Conclusion, Limitations & Future Scope
**Target Timing:** `6:10 – 6:45` (35 seconds)

> "In conclusion, this project successfully bridges the gap between declarative configuration management and proactive observability:
> - We engineered a resilient two-tier cloud architecture on AWS.
> - We solved complex Linux include precedence issues in MySQL.
> - We validated autonomous recovery and proved catalog idempotency.
> 
> Regarding honest observations: during our audit, Nagios reported `SWAP CRITICAL: 0% free (0 MB out of 0 MB)` on the management node. We investigated and confirmed this is the standard behavior of vanilla AWS EC2 Ubuntu AMIs, which allocate zero swap partitions by default. This is an expected cloud virtualization artifact, not a system defect.
> 
> Looking forward, this system can be expanded by integrating **Nagios Event Handlers** to automatically trigger Puppet runs via AWS Systems Manager upon HARD CRITICAL events, and utilizing **Terraform** for declarative cloud provisioning.
> 
> Thank you for your time and attention. I am now open to your questions."

---

## Post-Presentation Viva Readiness
* Keep terminal windows open or readily available with SSH profiles.
* If asked to demonstrate commands, follow the exact non-disruptive sequence in [report/live_demo_guide.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/live_demo_guide.md).
* Refer to [report/viva_questions.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/viva_questions.md) for detailed technical defense answers.
