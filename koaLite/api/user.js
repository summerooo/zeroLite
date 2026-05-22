const response = require('../config/response');
const { pool } = require('../db/db');
const md5 = require('md5');

module.exports = {
  get: {
    // 获取用户分页列表
    async list(ctx) {
      try {
        const { page = 1, pageSize = 10, username, phonenumber, status, roleId, stationId } = ctx.query;
        const limit = Number(pageSize);
        const offset = (Number(page) - 1) * limit;

        let sql = `
          SELECT u.user_id, u.username, u.nick_name, u.phonenumber, u.status, u.role_id, u.station_id, u.remark, DATE_FORMAT(u.create_time, '%Y-%m-%d %H:%i:%s') as create_time, r.role_name, s.station_name
          FROM sys_user u
          LEFT JOIN sys_role r ON u.role_id = r.role_id
          LEFT JOIN sys_station s ON u.station_id = s.station_id
          WHERE 1=1
        `;
        let countSql = 'SELECT COUNT(1) as total FROM sys_user u WHERE 1=1';
        const params = [];
        const countParams = [];

        if (username) {
          sql += ' AND u.username LIKE ?';
          countSql += ' AND u.username LIKE ?';
          params.push(`%${username}%`);
          countParams.push(`%${username}%`);
        }
        if (phonenumber) {
          sql += ' AND u.phonenumber LIKE ?';
          countSql += ' AND u.phonenumber LIKE ?';
          params.push(`%${phonenumber}%`);
          countParams.push(`%${phonenumber}%`);
        }
        if (status) {
          sql += ' AND u.status = ?';
          countSql += ' AND u.status = ?';
          params.push(status);
          countParams.push(status);
        }
        if (roleId) {
          sql += ' AND u.role_id = ?';
          countSql += ' AND u.role_id = ?';
          params.push(roleId);
          countParams.push(roleId);
        }
        if (stationId) {
          sql += ' AND u.station_id = ?';
          countSql += ' AND u.station_id = ?';
          params.push(stationId);
          countParams.push(stationId);
        }

        sql += ' ORDER BY u.create_time DESC LIMIT ? OFFSET ?';
        params.push(limit, offset);

        const [rows] = await pool.query(sql, params);
        const [totalRow] = await pool.query(countSql, countParams);
        const total = totalRow[0].total;

        response.pageSuccess(ctx, rows, total, page, pageSize);
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '查询用户列表失败');
      }
    },

    // 获取当前登录用户的信息及权限路由菜单
    async info(ctx) {
      try {
        // 从 header 的 Authorization: Bearer <token> 解析，此处作为演示简化处理：默认返回登录成功的用户信息
        const authHeader = ctx.headers['authorization'];
        if (!authHeader) {
          return response.unauthorized(ctx, '请先登录');
        }

        // 可以设计一个简易 Token 的匹配，由于只是精简版，我们将 mock 出来的 token 带有一个前缀
        // 比如 `admin_token` 即代表超级管理员
        let username = 'admin';
        if (authHeader.includes('token_')) {
          // 比如 token_user1，就代表是 user1，也可以用简单的数据库反查
          const tokenVal = authHeader.replace('Bearer ', '');
          const parts = tokenVal.split('_');
          if (parts.length >= 3) {
            // mock_token_username_timestamp 这种格式
            username = parts[2] || 'admin';
          }
        }

        // 查询数据库
        const [users] = await pool.execute(
          'SELECT user_id, username, nick_name, phonenumber, status, role_id, station_id FROM sys_user WHERE username = ? LIMIT 1',
          [username]
        );

        if (users.length === 0) {
          return response.notFound(ctx, '用户不存在');
        }

        const user = users[0];
        if (user.status === '1') {
          return response.forbidden(ctx, '账号已停用，请联系管理员');
        }

        // 根据用户的 role_id 查询拥有的菜单列表
        let menus = [];
        if (user.role_id) {
          // 如果是超级管理员(role_id = 1)或获取该角色的权限菜单
          const [menuRows] = await pool.execute(`
            SELECT m.* 
            FROM sys_menu m
            INNER JOIN sys_role_menu rm ON m.menu_id = rm.menu_id
            WHERE rm.role_id = ? AND m.status = '0'
            ORDER BY m.order_num ASC
          `, [user.role_id]);
          menus = menuRows;
        }

        response.success(ctx, {
          user,
          menus
        });
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '获取用户信息失败');
      }
    },

    // 获取用户详情
    async detail(ctx) {
      try {
        const { id } = ctx.query;
        if (!id) return response.paramError(ctx, '用户ID不能为空');

        const [rows] = await pool.execute(
          'SELECT user_id, username, nick_name, phonenumber, status, role_id, station_id, remark, create_time FROM sys_user WHERE user_id = ? LIMIT 1',
          [id]
        );

        if (rows.length === 0) {
          return response.notFound(ctx, '未找到该用户');
        }
        response.success(ctx, rows[0]);
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '获取用户详情失败');
      }
    }
  },

  post: {
    // 用户登录
    async login(ctx) {
      try {
        const { username, password } = ctx.request.body;
        if (!username || !password) {
          return response.paramError(ctx, '用户名和密码不能为空');
        }

        // 查询数据库：支持使用用户名或手机号登录
        const [users] = await pool.execute(
          'SELECT * FROM sys_user WHERE username = ? OR phonenumber = ? LIMIT 1',
          [username, username]
        );

        if (users.length === 0) {
          return response.businessError(ctx, '用户名或密码错误');
        }

        const user = users[0];
        // 统一在后端使用 MD5 处理明文密码并与数据库对比
        if (user.password !== md5(password)) {
          return response.businessError(ctx, '用户名或密码错误');
        }

        if (user.status === '1') {
          return response.businessError(ctx, '账号已被停用，请联系管理员');
        }

        // 登录成功，生成 token 返回
        const token = `mock_token_${username}_${Date.now()}`;
        response.success(ctx, {
          token,
          username: user.username,
          nickName: user.nick_name,
          roleId: user.role_id
        }, '登录成功');
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '登录服务异常');
      }
    },

    // 新增用户
    async add(ctx) {
      try {
        const {
          username,
          nickName,
          password = 'admin', // 默认密码为 admin (或者 123456)
          phonenumber = '',
          status = '0',
          roleId = null,
          stationId = null,
          remark = ''
        } = ctx.request.body;

        if (!username || !nickName) {
          return response.paramError(ctx, '用户账号和昵称不能为空');
        }

        // 校验用户名是否重复
        const [exists] = await pool.execute('SELECT 1 FROM sys_user WHERE username = ? LIMIT 1', [username]);
        if (exists.length > 0) {
          return response.businessError(ctx, '该账号已被占用，请更换其他账号');
        }

        const sql = `INSERT INTO sys_user 
          (username, nick_name, password, phonenumber, status, role_id, station_id, remark) 
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;

        const [result] = await pool.execute(sql, [
          username, nickName, md5(password), phonenumber, status, roleId, stationId || null, remark
        ]);

        response.success(ctx, { userId: result.insertId }, '添加用户成功');
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '添加用户失败');
      }
    },

    // 更新用户
    async update(ctx) {
      try {
        const {
          userId,
          nickName,
          password,
          phonenumber,
          status,
          roleId,
          stationId,
          remark
        } = ctx.request.body;

        if (!userId) {
          return response.paramError(ctx, '用户ID不能为空');
        }
        if (!nickName) {
          return response.paramError(ctx, '用户昵称不能为空');
        }

        // 根据传值构造修改字段，因为密码可能不修改（如果传入了密码就更新，没传入就不更新）
        let sql = 'UPDATE sys_user SET nick_name = ?, phonenumber = ?, status = ?, role_id = ?, station_id = ?, remark = ?';
        const params = [nickName, phonenumber || '', status || '0', roleId, stationId || null, remark || ''];

        if (password) {
          sql += ', password = ?';
          params.push(md5(password));
        }

        sql += ' WHERE user_id = ?';
        params.push(userId);

        await pool.execute(sql, params);
        response.success(ctx, null, '修改用户成功');
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '修改用户失败');
      }
    },

    // 删除用户
    async delete(ctx) {
      try {
        const { id } = ctx.request.body;
        const userId = id || ctx.request.body.userId;

        if (!userId) {
          return response.paramError(ctx, '用户ID不能为空');
        }

        // 禁止删除超级管理员用户
        if (Number(userId) === 1) {
          return response.businessError(ctx, '内置超级管理员账号不允许删除');
        }

        await pool.execute('DELETE FROM sys_user WHERE user_id = ?', [userId]);
        response.success(ctx, null, '删除用户成功');
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '删除用户失败');
      }
    }
  }
};
