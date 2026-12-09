# ==============================================================================
# Puppet Module: apache
# Course: INT333 Advanced Configuration Management
# File: puppet/modules/apache/manifests/init.pp
# Purpose: Installs, enables, and manages Apache HTTP Server with custom homepage.
# ==============================================================================

class apache {

  # 1. Package Installation
  package { 'apache2':
    ensure => installed,
  }

  # 2. Service Management (Idempotent State: running and enabled at boot)
  service { 'apache2':
    ensure     => running,
    enable     => true,
    hasrestart => true,
    hasstatus  => true,
    require    => Package['apache2'],
  }

  # 3. Custom Managed Homepage
  file { '/var/www/html/index.html':
    ensure  => file,
    owner   => 'www-data',
    group   => 'www-data',
    mode    => '0644',
    source  => 'puppet:///modules/apache/index.html',
    require => Package['apache2'],
    notify  => Service['apache2'],
  }
}
