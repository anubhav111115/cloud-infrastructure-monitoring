# ==============================================================================
# Master Site Manifest (site.pp)
# Course: INT333 Advanced Configuration Management
# File: puppet/manifests/site.pp
# Purpose: Authoritative node classification for the cloud infrastructure.
# ==============================================================================

# Node definition for the Application Server (Web + Database Tiers)
node 'appserver' {
  include apache
  include mysql
}

# Fallback definition for unclassified or new nodes
node default {
  # Base node policy
}
