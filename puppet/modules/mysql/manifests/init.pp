# ==============================================================================
# Puppet Module: mysql
# Course: INT333 Advanced Configuration Management
# File: puppet/modules/mysql/manifests/init.pp
# Purpose: Installs, enables, and binds MySQL Server to the private IP interface.
# ==============================================================================

class mysql {

  # 1. Package Installation
  package { 'mysql-server':
    ensure => installed,
  }

  # 2. Service Management (Idempotent State: running and enabled at boot)
  service { 'mysql':
    ensure     => running,
    enable     => true,
    hasrestart => true,
    hasstatus  => true,
    require    => Package['mysql-server'],
  }

  # 3. Cleanup Legacy Configuration (Fix configuration precedence override)
  # Ensures obsolete 99-private-network.cnf is removed so it does not conflict
  file { '/etc/mysql/mysql.conf.d/99-private-network.cnf':
    ensure => absent,
    notify => Service['mysql'],
  }

  # 4. Private Network Configuration Override
  # Named 'zz-private-network.cnf' to guarantee alphabetical precedence over default 'mysqld.cnf'.
  # Binds MySQL strictly to private IP 172.31.39.58 (No public exposure, no credentials stored).
  file { '/etc/mysql/mysql.conf.d/zz-private-network.cnf':
    ensure  => file,
    owner   => 'root',
    group   => 'root',
    mode    => '0644',
    content => "[mysqld]\nbind-address = 172.31.39.58\n",
    require => Package['mysql-server'],
    notify  => Service['mysql'],
  }
}
