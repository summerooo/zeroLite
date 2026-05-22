const response = require('../config/response');

/**
 * @swagger
 * tags:
 *   - name: 示例接口
 *     description: 简单的示例接口
 */

module.exports = {
  get: {
    /**
     * @swagger
     * /hello/greet:
     *   get:
     *     summary: 返回问候语
     *     tags: [示例接口]
     *     responses:
     *       200:
     *         description: 成功返回问候语
     */
    async greet(ctx) {
      response.success(ctx, { message: 'Hello from KoaLite!' });
    },

    /**
     * @swagger
     * /hello/time:
     *   get:
     *     summary: 返回服务器当前时间
     *     tags: [示例接口]
     *     responses:
     *       200:
     *         description: 成功返回时间
     */
    async time(ctx) {
      response.success(ctx, { time: new Date().toISOString() });
    },
  },
  post: {
    /**
     * @swagger
     * /hello/echo:
     *   post:
     *     summary: 回显请求体
     *     tags: [示例接口]
     *     consumes:
     *       - application/json
     *     parameters:
     *       - in: body
     *         name: payload
     *         schema:
     *           type: object
     *           properties:
     *             data:
     *               type: string
     *               example: "test"
     *     responses:
     *       200:
     *         description: 回显成功
     */
    async echo(ctx) {
      const { data } = ctx.request.body || {};
      response.success(ctx, { echo: data });
    },
  },
};
