// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface ISwapRouter {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }
    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
}

/// @title SwapExecutor - Executes DEX swaps on behalf of ConsensusVault
contract SwapExecutor {
    enum Action { HOLD, BUY, SELL }

    struct SwapRecord {
        bytes32 txHash;
        uint256 amountIn;
        uint256 amountOut;
        Action action;
        uint256 timestamp;
    }

    address public immutable vault;
    address public router;
    address public weth;
    address public usdc;
    uint24 public poolFee;

    int256 public netPosition;
    int256 public realizedPnl;
    SwapRecord[] public swapHistory;

    uint256 private _roundId;

    event SwapExecuted(uint256 indexed roundId, Action action, uint256 amountIn, uint256 amountOut);

    modifier onlyVault() {
        require(msg.sender == vault, "Only vault");
        _;
    }

    constructor(address vault_, address router_, address weth_, address usdc_, uint24 poolFee_) {
        vault = vault_;
        router = router_;
        weth = weth_;
        usdc = usdc_;
        poolFee = poolFee_;
    }

    function executeSwap(Action action, uint256 amount) external onlyVault returns (uint256 amountOut) {
        require(action == Action.BUY || action == Action.SELL, "Invalid action");

        address tokenIn;
        address tokenOut;

        if (action == Action.BUY) {
            tokenIn = usdc;
            tokenOut = weth;
        } else {
            tokenIn = weth;
            tokenOut = usdc;
        }

        IERC20(tokenIn).approve(router, amount);

        amountOut = ISwapRouter(router).exactInputSingle(
            ISwapRouter.ExactInputSingleParams({
                tokenIn: tokenIn,
                tokenOut: tokenOut,
                fee: poolFee,
                recipient: address(this),
                amountIn: amount,
                amountOutMinimum: 0,
                sqrtPriceLimitX96: 0
            })
        );

        if (action == Action.BUY) {
            netPosition += int256(amountOut);
        } else {
            netPosition -= int256(amount);
            realizedPnl += int256(amountOut) - int256(amount);
        }

        _roundId++;
        swapHistory.push(SwapRecord({
            txHash: blockhash(block.number - 1),
            amountIn: amount,
            amountOut: amountOut,
            action: action,
            timestamp: block.timestamp
        }));

        emit SwapExecuted(_roundId, action, amount, amountOut);
    }

    function getPosition() external view returns (int256 net, uint256 wethBalance, uint256 usdcBalance) {
        net = netPosition;
        wethBalance = IERC20(weth).balanceOf(address(this));
        usdcBalance = IERC20(usdc).balanceOf(address(this));
    }

    function getSwapHistoryLength() external view returns (uint256) {
        return swapHistory.length;
    }
}
