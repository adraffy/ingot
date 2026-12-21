import {
  type Address,
  createPublicClient,
  encodeFunctionData,
  getContract,
  http,
} from "viem";
import { mainnet } from "viem/chains";
import { IVault } from "./contracts/IVault.sol";
import { Vault } from "./contracts/Vault.sol";

const client = createPublicClient({ chain: mainnet, transport: http() });
const vault = getContract({
  address: "0x0000000000000000000000000000000000000001",
  abi: Vault.abi,
  client,
});

export async function demo(user: Address) {
  const bal: bigint = await vault.read.balanceOf([user]);
  const total: bigint = await vault.read.totalDeposits();

  const data = encodeFunctionData({
    abi: Vault.abi,
    functionName: "withdraw",
    args: [1n, user],
  });
  const data2 = encodeFunctionData({
    abi: Vault.abi,
    functionName: "withdraw",
    args: [1n],
  });

  const iface: "IVault" = IVault.contractName;
  const source: "contracts/Vault.sol" = Vault.sourceName; // relative to the project root (test/)
  return { bal, total, data, data2, iface, source };
}
