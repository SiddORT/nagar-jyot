import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import polesRouter from "./poles";
import publicPolesRouter from "./public-poles";
import complaintsRouter from "./complaints";
import adminComplaintsRouter from "./admin-complaints";
import gisAnalyticsRouter from "./gis-analytics";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(publicPolesRouter);
router.use(complaintsRouter);
router.use(adminComplaintsRouter);
router.use(gisAnalyticsRouter);
router.use(polesRouter);

export default router;
