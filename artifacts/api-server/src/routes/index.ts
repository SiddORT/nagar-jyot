import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import polesRouter from "./poles";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(polesRouter);

export default router;
