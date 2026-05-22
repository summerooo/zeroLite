const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const env = require('../config/env');
const { pool } = require('../config/mysql');

// 自动初始化数据库表和默认数据
async function initDatabase() {
  console.log('Checking database connection & initializing schemas...');
  try {
    // 1. 先尝试在不指定数据库的情况下连接，并自动创建目标数据库（如果不存在的话）
    try {
      const tempConnection = await mysql.createConnection({
        host:     env.MYSQL_HOST,
        user:     env.MYSQL_USER,
        password: env.MYSQL_PASSWORD,
      });
      await tempConnection.query(`CREATE DATABASE IF NOT EXISTS \`${env.MYSQL_DATABASE}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
      await tempConnection.end();
      console.log(`Database '${env.MYSQL_DATABASE}' checked/created successfully.`);
    } catch (dbCreateError) {
      console.warn('Attempt to automatically create database failed, trying connection pool directly. Error:', dbCreateError.message);
    }

    // 2. 使用常规连接池连接数据库并验证表结构
    const connection = await pool.getConnection();
    console.log('Database connected successfully!');

    // 读取 init.sql 文件内容
    const sqlPath = path.join(__dirname, 'init.sql');
    if (!fs.existsSync(sqlPath)) {
      console.warn('init.sql file not found, skipping schema check.');
      connection.release();
      return;
    }

    const sqlContent = fs.readFileSync(sqlPath, 'utf8');
    
    // 按照分号拆分 SQL 语句，需要排除注释行并合并多行语句
    const statements = sqlContent
      .split(';')
      .map(statement => {
        return statement
          .split('\n')
          .filter(line => !line.trim().startsWith('--') && !line.trim().startsWith('#'))
          .join('\n')
          .trim();
      })
      .filter(statement => statement.length > 0);

    // 逐条执行 SQL
    for (const sql of statements) {
      try {
        await connection.query(sql);
      } catch (err) {
        console.error('Failed to execute query:', sql);
        console.error(err);
      }
    }
    
    console.log('Database schemas verified & initialized successfully!');

    // 3. 执行额外的平滑升级（添加站点管理相关表与字段）
    console.log('Running schema upgrades for Station Management...');
    
    // 创建 sys_station 表
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`sys_station\` (
        \`station_id\` int(11) NOT NULL AUTO_INCREMENT COMMENT '站点ID',
        \`station_name\` varchar(100) NOT NULL COMMENT '站点名称',
        \`status\` char(1) DEFAULT '0' COMMENT '站点状态（0正常 1停用）',
        \`remark\` varchar(500) DEFAULT NULL COMMENT '备注',
        \`create_time\` datetime DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
        PRIMARY KEY (\`station_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='站点管理表';
    `);

    // 插入默认站点数据
    await connection.query(`
      INSERT IGNORE INTO \`sys_station\` (\`station_id\`, \`station_name\`, \`status\`, \`remark\`) VALUES
      (1, '总部站点', '0', '系统默认创建的总部站点'),
      (2, '分部站点 A', '0', '系统默认创建的分部站点');
    `);

    // 检测并为 sys_user 增加 station_id 字段
    const [userColumns] = await connection.query("SHOW COLUMNS FROM `sys_user` LIKE 'station_id'");
    if (userColumns.length === 0) {
      await connection.query("ALTER TABLE \`sys_user\` ADD COLUMN \`station_id\` int(11) DEFAULT NULL COMMENT '站点ID'");
      console.log("Added column 'station_id' to table 'sys_user'.");
    }

    // 注册站点管理菜单并授权给超级管理员 (role_id = 1)
    await connection.query(`
      INSERT IGNORE INTO \`sys_menu\` (\`menu_id\`, \`menu_name\`, \`parent_id\`, \`order_num\`, \`path\`, \`menu_type\`, \`visible\`, \`status\`, \`icon\`) VALUES
      (104, '站点管理', 100, 4, '/system/station', 'C', '0', '0', 'Platform');
    `);

    await connection.query(`
      INSERT IGNORE INTO \`sys_role_menu\` (\`role_id\`, \`menu_id\`) VALUES
      (1, 104);
    `);
    console.log('Station Management schema upgrades completed!');

    connection.release();
  } catch (error) {
    console.error('Database connection / initialization failed:');
    console.error(error);
  }
}

// 自动初始化
initDatabase();

module.exports = {
  pool,
  initDatabase,
};
