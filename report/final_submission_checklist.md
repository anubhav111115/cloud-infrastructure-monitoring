# Final Project Submission & Academic Defense Checklist

**Course Code:** INT333 — Advanced Configuration Management  
**Project Title:** Cloud Infrastructure Automation and Intelligent Server Monitoring System  
**Academic Degree:** Bachelor of Technology in Computer Science & Engineering  
**Submission Term:** November 2026  

---

## 1. Candidate & Institutional Placeholders
> [!NOTE]
> The following placeholders must be filled in with your official university credentials prior to final report printing and slide export. Do not submit with unedited placeholder tags.

* [ ] **Candidate Full Name:** `[Insert Full Student Name Here]`
* [ ] **University Registration / Roll Number:** `[Insert Official Registration Number Here]`
* [ ] **Academic Degree & Branch:** Bachelor of Technology in Computer Science & Engineering
* [ ] **Course Code & Title:** INT333: Advanced Configuration Management
* [ ] **Faculty Supervisor / Mentor Name:** `[Insert Faculty Supervisor Name Here]`
* [ ] **Academic Department:** Department of Computer Science & Engineering
* [ ] **Academic Institution / University:** `[Insert University Name Here]`
* [ ] **Date of Defense / Submission:** `[Insert Date of Submission Here]`

---

## 2. Source Code & Configuration Files Audit

| Category | Component / File | Location in Repository | Verification Status |
| :--- | :--- | :--- | :---: |
| **Puppet** | Main Node Classification | `puppet/manifests/site.pp` | [x] Verified |
| **Puppet** | Apache Module Manifest | `puppet/modules/apache/manifests/init.pp` | [x] Verified |
| **Puppet** | Apache Landing Page | `puppet/modules/apache/files/index.html` | [x] Verified |
| **Puppet** | MySQL Module Manifest | `puppet/modules/mysql/manifests/init.pp` | [x] Verified |
| **Puppet** | MySQL Precedence Config | `puppet/modules/mysql/files/zz-private-network.cnf` | [x] Verified |
| **Puppet** | Module Readme & Usage | `puppet/README.md` | [x] Verified |
| **Nagios** | Host Definition | `nagios/hosts/appserver.cfg` | [x] Verified |
| **Nagios** | Services Definition | `nagios/services/appserver_services.cfg` | [x] Verified |
| **Nagios** | Nagios Documentation | `nagios/README.md` | [x] Verified |
| **Scripts** | Nagios Status Audit Script | `scripts/nagios_status.sh` | [x] Verified |
| **Scripts** | Forced Service Check Script | `scripts/force_check.sh` | [x] Verified |

---

## 3. Project Documentation Audit

| Document | Purpose | File Path | Status |
| :--- | :--- | :--- | :---: |
| **Project Master Readme** | Complete project manual, deployment guide, architecture summary | [README.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/README.md) | [x] Complete |
| **System Architecture Specification** | Complete two-tier technical specification with Mermaid diagrams | [report/architecture.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/architecture.md) | [x] Complete |
| **Formal Academic Project Report** | Comprehensive B.Tech project paper with full academic structure | [report/project_report.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/project_report.md) | [x] Complete |
| **Infrastructure Inventory** | Public/Private IPs, hostnames, and component specs | [infrastructure_inventory.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/infrastructure_inventory.md) | [x] Complete |
| **Local Infrastructure Inventory** | Current SSH alias mappings and operational credentials | [infrastructure_inventory.local.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/infrastructure_inventory.local.md) | [x] Complete |

---

## 4. Test Evidence & Validation Reports

| Evidence Artifact | Purpose | File Path | Status |
| :--- | :--- | :--- | :---: |
| **Test Cases Specification** | Detailed test cases TEST-01 to TEST-06 with acceptance criteria | [testing/test_cases.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/testing/test_cases.md) | [x] Passed |
| **Raw Test Results Log** | Actual terminal logs from Stage 9.2 failure & recovery tests | [testing/test_results.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/testing/test_results.md) | [x] Verified |
| **Failure & Recovery Post-Mortem** | Comprehensive analysis of Apache & MySQL tests, state transitions, SLAs | [testing/failure_recovery_report.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/testing/failure_recovery_report.md) | [x] Complete |

---

## 5. Presentation, Speaking Script & Demonstration

| Defense Component | File Path | Target Output / Tool | Status |
| :--- | :--- | :--- | :---: |
| **10-Slide Deck Specification** | [report/presentation_slides.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/presentation_slides.md) | Compatible with PowerPoint, Gamma, Marp, Google Slides | [x] Complete |
| **Presentation Outline** | [report/presentation_outline.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/presentation_outline.md) | Slide structure, slide-by-slide screenshot prompts | [x] Complete |
| **Speaking Script (5–7 Mins)** | [report/presentation_script.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/presentation_script.md) | Natural spoken text with verbal transitions & timing | [x] Complete |
| **Live Practical Demo Guide** | [report/live_demo_guide.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/live_demo_guide.md) | 13-step non-disruptive live walkthrough sequence | [x] Complete |
| **Viva Voce Preparation** | [report/viva_questions.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/viva_questions.md) | 100 questions & answers covering all domains | [x] Complete |

---

## 6. Screenshot & Visual Evidence Checklist
> [!TIP]
> The screenshots listed below should be captured directly from your active workstation during the live demonstration walkthrough and pasted into your presentation slide deck:

* [ ] **Screenshot 1 (Slide 4):** OpenSSH terminal sessions connected to `int333-management` (`puppet`) and `int333-application` (`appserver`).
* [ ] **Screenshot 2 (Slide 5):** Puppet CA valid signed certificates output: `sudo /opt/puppetlabs/bin/puppetserver ca list --all`.
* [ ] **Screenshot 3 (Slide 6):** MySQL listening socket: `sudo ss -tulpn | grep 3306` showing binding to `172.31.39.58:3306`.
* [ ] **Screenshot 4 (Slide 6):** Directory listing of `/etc/mysql/mysql.conf.d/` showing `zz-private-network.cnf` present and `99-private-network.cnf` absent.
* [ ] **Screenshot 5 (Slide 7):** Nagios Core Web Interface (`http://<mgmt-ip>/nagios/`) showing Host Status grid and Service Status grid.
* [ ] **Screenshot 6 (Slide 8):** Terminal output of `systemctl stop apache2` and `check_http` returning Exit Code 2 (CRITICAL).
* [ ] **Screenshot 7 (Slide 9):** Terminal output of `puppet agent -t` restoring service with `ensure changed 'stopped' to 'running'`.
* [ ] **Screenshot 8 (Slide 9):** Terminal output of `puppet agent -t --noop` proving idempotency with 0 changes applied in 0.45s.
* [ ] **Screenshot 9 (Slide 10):** Terminal output of `free -h` and `/proc/swaps` demonstrating 0B swap space on AWS EC2 AMI.

---

## 7. Remaining Manual Actions for Student

1. **Personalize Placeholders:**
   - Open [report/project_report.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/project_report.md) and [report/presentation_slides.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/presentation_slides.md).
   - Replace candidate name, registration number, and supervisor details with your real information.
2. **Import Slide Deck:**
   - Copy the contents of [report/presentation_slides.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/presentation_slides.md) into PowerPoint, Gamma.app, or Marp to generate your final formatted `.pptx` or presentation file.
3. **Capture & Insert Live Screenshots:**
   - Follow [report/live_demo_guide.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/live_demo_guide.md) to run the non-disruptive commands and paste the real screenshots into the slide deck.
4. **Rehearse Presentation:**
   - Practice delivering [report/presentation_script.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/presentation_script.md) with a timer to ensure your delivery falls comfortably within the 5–7 minute window.
5. **Review Viva Q&A:**
   - Study [report/viva_questions.md](file:///c:/Academic%20Projects/Devops%20Project/Cloud-Infrastructure-Monitoring/report/viva_questions.md) (100 questions) to ensure quick, confident verbal answers during examiner questioning.
