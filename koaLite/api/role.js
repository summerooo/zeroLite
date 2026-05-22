const response = require('../config/response');
const { pool } = require('../db/db');

module.exports = {
  get: {
    // 分页查询角色列表
    async list(ctx) {
      try {
        const { page = 1, pageSize = 10, roleName, status } = ctx.query;
        const limit = Number(pageSize);
        const offset = (Number(page) - 1) * limit;

        let sql = 'SELECT * FROM sys_role WHERE 1=1';
        let countSql = 'SELECT COUNT(1) as total FROM sys_role WHERE 1=1';
        const params = [];
        const countParams = [];

        if (roleName) {
          sql += ' AND role_name LIKE ?';
          countSql += ' AND role_name LIKE ?';
          params.push(`%${roleName}%`);
          countParams.push(`%${roleName}%`);
        }
        if (status) {
          sql += ' AND status = ?';
          countSql += ' AND status = ?';
          params.push(status);
          countParams.push(status);
        }

        sql += ' ORDER BY role_sort ASC, create_time DESC LIMIT ? OFFSET ?';
        params.push(limit, offset);

        const [rows] = await pool.query(sql, params);
        const [totalRow] = await pool.query(countSql, countParams);
        const total = totalRow[0].total;

        // 对每一个角色，查出它绑定的 menuIds
        for (const role of rows) {
          const [menuRows] = await pool.execute(
            'SELECT menu_id FROM sys_role_menu WHERE role_id = ?', 
            [role.role_id]
          );
          role.menuIds = menuRows.map(r => r.menu_id);
        }

        response.pageSuccess(ctx, rows, total, page, pageSize);
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '查询角色列表失败');
      }
    },

    // 查询所有启用角色（用于下拉框选择）
    async all(ctx) {
      try {
        const [rows] = await pool.execute(
          "SELECT role_id, role_name FROM sys_role WHERE status = '0' ORDER BY role_sort ASC"
        );
        response.success(ctx, rows);
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '获取所有角色失败');
      }
    }
  },

  post: {
    // 新增角色
    async add(ctx) {
      const connection = await pool.getConnection();
      try {
        const {
          roleName,
          roleKey,
          roleSort = 0,
          status = '0',
          menuIds = [],
          remark = ''
        } = ctx.request.body;

        if (!roleName || !roleKey) {
          connection.release();
          return response.paramError(ctx, '角色名称和权限字符不能为空');
        }

        await connection.beginTransaction();

        // 插入角色表
        const insertRoleSql = `INSERT INTO sys_role 
          (role_name, role_key, role_sort, status, remark) 
          VALUES (?, ?, ?, ?, ?)`;
        const [roleResult] = await connection.execute(insertRoleSql, [
          roleName, roleKey, roleSort, status, remark
        ]);
        
        const roleId = roleResult.insertId;

        // 插入角色菜单关联表
        if (menuIds.length > 0) {
          const insertRelationSql = 'INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)';
          for (const menuId of menuIds) {
            await connection.execute(insertRelationSql, [roleId, menuId]);
          }
        }

        await connection.commit();
        connection.release();
        response.success(ctx, { roleId }, '添加角色成功');
      } catch (error) {
        await connection.rollback();
        connection.release();
        console.error(error);
        response.serverError(ctx, '添加角色失败');
      }
    },

    // 修改角色
    async update(ctx) {
      const connection = await pool.getConnection();
      try {
        const {
          roleId,
          roleName,
          roleKey,
          roleSort,
          status,
          menuIds = [],
          remark
        } = ctx.request.body;

        if (!roleId) {
          connection.release();
          return response.paramError(ctx, '角色ID不能为空');
        }
        if (!roleName || !roleKey) {
          connection.release();
          return response.paramError(ctx, '角色名称和权限字符不能为空');
        }

        await connection.beginTransaction();

        // 更新角色主表
        const updateRoleSql = `UPDATE sys_role SET 
          role_name = ?, role_key = ?, role_sort = ?, status = ?, remark = ?
          WHERE role_id = ?`;
        await connection.execute(updateRoleSql, [
          roleName, roleKey, roleSort || 0, status || '0', remark || '', roleId
        ]);

        // 删除原有关联菜单
        await connection.execute('DELETE FROM sys_role_menu WHERE role_id = ?', [roleId]);

        // 插入新关联菜单
        if (menuIds.length > 0) {
          const insertRelationSql = 'INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)';
          for (const menuId of menuIds) {
            await connection.execute(insertRelationSql, [roleId, menuId]);
          }
        }

        await connection.commit();
        connection.release();
        response.success(ctx, null, '修改角色成功');
      } catch (error) {
        await connection.rollback();
        connection.release();
        console.error(error);
        response.serverError(ctx, '修改角色失败');
      }
    },

    // 删除角色
    async delete(ctx) {
      const connection = await pool.getConnection();
      try {
        const { id } = ctx.request.body;
        const roleId = id || ctx.request.body.roleId;

        if (!roleId) {
          connection.release();
          return response.paramError(ctx, '角色ID不能为空');
        }

        // 禁止删除超级管理员角色 (role_id = 1)
        if (Number(roleId) === 1) {
          connection.release();
          return response.businessError(ctx, '系统内置超级管理员角色不允许删除');
        }

        // 检查该角色是否已分配给用户
        const [users] = await connection.execute(
          'SELECT 1 FROM sys_user WHERE role_id = ? LIMIT 1', 
          [roleId]
        );
        if (users.length > 0) {
          connection.release();
          return response.businessError(ctx, '该角色已被分配给用户，不允许删除');
        }

        await connection.beginTransaction();

        // 删除角色表
        await connection.execute('DELETE FROM sys_role WHERE role_id = ?', [roleId]);
        // 删除角色菜单关联
        await connection.execute('DELETE FROM sys_role_menu WHERE role_id = ?', [roleId]);

        await connection.commit();
        connection.release();
        response.success(ctx, null, '删除角色成功');
      } catch (error) {
        await connection.rollback();
        connection.release();
        console.error(error);
        response.serverError(ctx, '删除角色失败');
      }
    }
  }
};
