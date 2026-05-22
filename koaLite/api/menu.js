const response = require('../config/response');
const { pool } = require('../db/db');

module.exports = {
  get: {
    // 获取全部菜单列表（前端自行转为树状结构展示）
    async list(ctx) {
      try {
        const { menuName, status } = ctx.query;
        let sql = 'SELECT * FROM sys_menu WHERE 1=1';
        const params = [];

        if (menuName) {
          sql += ' AND menu_name LIKE ?';
          params.push(`%${menuName}%`);
        }
        if (status) {
          sql += ' AND status = ?';
          params.push(status);
        }

        sql += ' ORDER BY order_num ASC, create_time DESC';

        const [rows] = await pool.execute(sql, params);
        response.success(ctx, rows);
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '查询菜单列表失败');
      }
    }
  },

  post: {
    // 新增菜单
    async add(ctx) {
      try {
        const {
          parentId = 0,
          menuType = 'C',
          icon = '#',
          orderNum = 0,
          menuName,
          path = '',
          visible = '0',
          status = '0'
        } = ctx.request.body;

        if (!menuName) {
          return response.paramError(ctx, '菜单名称不能为空');
        }

        const sql = `INSERT INTO sys_menu 
          (parent_id, menu_type, icon, order_num, menu_name, path, visible, status) 
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
        
        const [result] = await pool.execute(sql, [
          parentId, menuType, icon, orderNum, menuName, path, visible, status
        ]);

        response.success(ctx, { menuId: result.insertId }, '添加成功');
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '添加菜单失败');
      }
    },

    // 修改菜单
    async update(ctx) {
      try {
        const {
          menuId,
          parentId,
          menuType,
          icon,
          orderNum,
          menuName,
          path,
          visible,
          status
        } = ctx.request.body;

        if (!menuId) {
          return response.paramError(ctx, '菜单ID不能为空');
        }
        if (!menuName) {
          return response.paramError(ctx, '菜单名称不能为空');
        }

        const sql = `UPDATE sys_menu SET 
          parent_id = ?, menu_type = ?, icon = ?, order_num = ?, 
          menu_name = ?, path = ?, visible = ?, status = ?
          WHERE menu_id = ?`;

        await pool.execute(sql, [
          parentId || 0,
          menuType || 'C',
          icon || '#',
          orderNum || 0,
          menuName,
          path || '',
          visible || '0',
          status || '0',
          menuId
        ]);

        response.success(ctx, null, '修改成功');
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '修改菜单失败');
      }
    },

    // 删除菜单
    async delete(ctx) {
      try {
        const { id } = ctx.request.body; // 或者传入 menuId
        const menuId = id || ctx.request.body.menuId;

        if (!menuId) {
          return response.paramError(ctx, '菜单ID不能为空');
        }

        // 检查是否有子菜单
        const [children] = await pool.execute('SELECT 1 FROM sys_menu WHERE parent_id = ? LIMIT 1', [menuId]);
        if (children.length > 0) {
          return response.businessError(ctx, '存在子菜单，不允许删除');
        }

        // 检查是否有关联角色
        const [roles] = await pool.execute('SELECT 1 FROM sys_role_menu WHERE menu_id = ? LIMIT 1', [menuId]);
        if (roles.length > 0) {
          return response.businessError(ctx, '该菜单已被角色分配，不允许删除');
        }

        await pool.execute('DELETE FROM sys_menu WHERE menu_id = ?', [menuId]);
        response.success(ctx, null, '删除成功');
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '删除菜单失败');
      }
    }
  }
};
