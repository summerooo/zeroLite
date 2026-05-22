const response = require('../config/response');
const { pool } = require('../db/db');

module.exports = {
  get: {
    // 获取站点分页列表
    async list(ctx) {
      try {
        const { page = 1, pageSize = 10, stationName, status } = ctx.query;
        const limit = Number(pageSize);
        const offset = (Number(page) - 1) * limit;

        let sql = 'SELECT station_id, station_name, status, remark, DATE_FORMAT(create_time, "%Y-%m-%d %H:%i:%s") as create_time FROM sys_station WHERE 1=1';
        let countSql = 'SELECT COUNT(1) as total FROM sys_station WHERE 1=1';
        const params = [];
        const countParams = [];

        if (stationName) {
          sql += ' AND station_name LIKE ?';
          countSql += ' AND station_name LIKE ?';
          params.push(`%${stationName}%`);
          countParams.push(`%${stationName}%`);
        }
        if (status) {
          sql += ' AND status = ?';
          countSql += ' AND status = ?';
          params.push(status);
          countParams.push(status);
        }

        sql += ' ORDER BY create_time DESC LIMIT ? OFFSET ?';
        params.push(limit, offset);

        const [rows] = await pool.query(sql, params);
        const [totalRow] = await pool.query(countSql, countParams);
        const total = totalRow[0].total;

        response.pageSuccess(ctx, rows, total, page, pageSize);
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '查询站点列表失败');
      }
    },

    // 获取所有启用站点列表（下拉选择框使用）
    async all(ctx) {
      try {
        const [rows] = await pool.query(
          "SELECT station_id, station_name FROM sys_station WHERE status = '0' ORDER BY station_id ASC"
        );
        response.success(ctx, rows);
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '获取所有站点失败');
      }
    }
  },

  post: {
    // 新增站点
    async add(ctx) {
      try {
        const { stationName, status = '0', remark = '' } = ctx.request.body;

        if (!stationName) {
          return response.paramError(ctx, '站点名称不能为空');
        }

        const sql = `INSERT INTO sys_station (station_name, status, remark) VALUES (?, ?, ?)`;
        const [result] = await pool.execute(sql, [stationName, status, remark]);

        response.success(ctx, { stationId: result.insertId }, '添加站点成功');
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '添加站点失败');
      }
    },

    // 修改站点
    async update(ctx) {
      try {
        const { stationId, stationName, status, remark } = ctx.request.body;

        if (!stationId) {
          return response.paramError(ctx, '站点ID不能为空');
        }
        if (!stationName) {
          return response.paramError(ctx, '站点名称不能为空');
        }

        const sql = `UPDATE sys_station SET station_name = ?, status = ?, remark = ? WHERE station_id = ?`;
        await pool.execute(sql, [stationName, status || '0', remark || '', stationId]);

        response.success(ctx, null, '修改站点成功');
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '修改站点失败');
      }
    },

    // 删除站点
    async delete(ctx) {
      try {
        const { id } = ctx.request.body;
        const stationId = id || ctx.request.body.stationId;

        if (!stationId) {
          return response.paramError(ctx, '站点ID不能为空');
        }

        // 校验有无关联用户
        const [users] = await pool.execute('SELECT 1 FROM sys_user WHERE station_id = ? LIMIT 1', [stationId]);
        if (users.length > 0) {
          return response.businessError(ctx, '该站点已被分配给用户，不允许删除');
        }

        await pool.execute('DELETE FROM sys_station WHERE station_id = ?', [stationId]);
        response.success(ctx, null, '删除站点成功');
      } catch (error) {
        console.error(error);
        response.serverError(ctx, '删除站点失败');
      }
    }
  }
};
