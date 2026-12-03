import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import polesRouter from "./poles";
import publicPolesRouter from "./public-poles";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(publicPolesRouter);
router.use(polesRouter);

export default router;
